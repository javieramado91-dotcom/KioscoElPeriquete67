-- Ventas: tickets del mostrador y productos sin código (por peso o por unidad).
-- Solo agrega: una columna en productos, una tabla y funciones nuevas, y un dato
-- más en lo que devuelve caja_estado. No cambia filas existentes. La pantalla
-- anterior sigue funcionando con esta migración puesta: se aplica ANTES de
-- publicar la nueva.
-- Lo cobrado entra a la caja por kiosco.caja_anotar, con el mismo id de la venta:
-- se suma una sola vez. Lo que va a cuenta corriente es un cargo en movimientos.
-- Para volver atrás: supabase/reversiones/20270102050000_kiosco_ventas.sql

-- Por peso: el precio es por kilo y las cantidades van en gramos.
ALTER TABLE kiosco.productos ADD COLUMN por_peso boolean NOT NULL DEFAULT false;
GRANT SELECT (por_peso), INSERT (por_peso), UPDATE (por_peso) ON kiosco.productos TO authenticated;

CREATE TABLE kiosco.ventas (
  -- Lo genera el equipo: reintentar el mismo envío no la duplica.
  id text PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
  hecha_en timestamptz NOT NULL,
  total numeric(12, 2) NOT NULL CHECK (total > 0 AND total < 100000000),
  -- Lo vendido, con el nombre y el precio de ese momento:
  -- [{producto_id, nombre, por_peso, cantidad, precio, importe}]; el importe puede ir redondeado
  renglones jsonb NOT NULL CHECK (jsonb_typeof(renglones) = 'array'),
  cliente_id text,                              -- fue a su cuenta; vacío = cobrada
  descontado jsonb NOT NULL DEFAULT '{}'::jsonb, -- stock que bajó: {producto_id: unidades}
  anulada_en timestamptz,
  creado_por text,
  fecha_creacion timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ventas_hecha_idx ON kiosco.ventas (hecha_en DESC);

ALTER TABLE kiosco.ventas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON kiosco.ventas FROM PUBLIC, anon, authenticated;
-- La app solo lee; guardar y anular pasan por las funciones.
CREATE POLICY ventas_select_miembros ON kiosco.ventas
  FOR SELECT TO authenticated USING ((SELECT kiosco_private.es_miembro_activo()));
GRANT SELECT ON kiosco.ventas TO authenticated;
GRANT ALL PRIVILEGES ON kiosco.ventas TO service_role;

-- La caja donde suma una venta hecha en p_momento. Nunca frena la venta:
--  - si la de ese día existe (abierta o ya cerrada), es esa;
--  - antes de las 6, si la de hoy no se abrió, vale la de ayer;
--  - si no hay, abre la de hoy. Si quedó otra abierta, o la venta es de un día
--    anterior que subió tarde, la crea cerrada: suma igual y se puede reabrir.
CREATE FUNCTION kiosco_private.caja_para_venta(p_momento timestamptz, p_uid text) RETURNS text
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_ahora timestamptz := kiosco_private.caja_ahora();
  v_local timestamp := p_momento AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_dia text := to_char(v_local, 'YYYY-MM-DD');
  v_ayer text := to_char(v_local - interval '1 day', 'YYYY-MM-DD');
  v_abrir boolean;
  v_id text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('kiosco.caja_abrir')); -- el mismo turno que caja_abrir
  SELECT c.id INTO v_id FROM kiosco.cajas c
  WHERE c.fecha = v_dia OR (c.fecha = v_ayer AND extract(hour FROM v_local) < 6)
  ORDER BY c.fecha DESC LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  v_abrir := v_dia = to_char(v_ahora AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD')
    AND NOT EXISTS (SELECT 1 FROM kiosco.cajas c WHERE c.cerrada_en IS NULL);
  INSERT INTO kiosco.cajas (fecha, abierta_en, abierta_por, cerrada_en, cerrada_por, total)
  VALUES (v_dia, LEAST(p_momento, v_ahora), p_uid,
    CASE WHEN NOT v_abrir THEN v_ahora END, CASE WHEN NOT v_abrir THEN p_uid END, CASE WHEN NOT v_abrir THEN 0 END)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Guarda una venta: {id, hecha_en, total, renglones, cliente_id, cliente_nuevo}.
-- cliente_nuevo: nombre, si la cuenta se abre en el momento.
CREATE FUNCTION kiosco.venta_guardar(p_venta jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := kiosco_private.caja_exigir_miembro();
  v_ahora timestamptz := kiosco_private.caja_ahora();
  v_id text := p_venta ->> 'id';
  v_hecha timestamptz := (p_venta ->> 'hecha_en')::timestamptz;
  v_total numeric := (p_venta ->> 'total')::numeric;
  v_cliente text := p_venta ->> 'cliente_id';
  v_renglones jsonb := p_venta -> 'renglones';
  v_descontado jsonb := '{}'::jsonb;
  v_bajo numeric;
  v_detalle text;
  r record;
BEGIN
  IF v_total IS DISTINCT FROM (SELECT sum(x.importe) FROM jsonb_to_recordset(v_renglones) AS x(importe numeric)) THEN
    RAISE EXCEPTION 'El total no coincide con lo vendido.' USING ERRCODE = '22023';
  END IF;
  -- Reloj del equipo mal puesto: vale la hora del servidor.
  IF v_hecha IS NULL OR v_hecha NOT BETWEEN v_ahora - interval '15 days' AND v_ahora + interval '5 minutes' THEN
    v_hecha := v_ahora;
  END IF;

  INSERT INTO kiosco.ventas (id, hecha_en, total, renglones, cliente_id, creado_por)
  VALUES (v_id, v_hecha, v_total, v_renglones, v_cliente, v_uid)
  ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN -- ya había llegado: no se hace nada de nuevo
    RETURN jsonb_build_object('resultado', 'repetida', 'estado', kiosco.caja_estado());
  END IF;

  IF v_cliente IS NULL THEN
    PERFORM kiosco.caja_anotar(v_id, kiosco_private.caja_para_venta(v_hecha, v_uid), v_total, v_hecha);
  ELSE
    IF p_venta ->> 'cliente_nuevo' IS NOT NULL THEN
      INSERT INTO kiosco.clientes (id, nombre, telefono, notas, creado_por)
      VALUES (v_cliente, p_venta ->> 'cliente_nuevo', '', '', v_uid) ON CONFLICT (id) DO NOTHING;
    END IF;
    SELECT string_agg(x.nombre, ', ') INTO v_detalle
    FROM (SELECT e.item ->> 'nombre' AS nombre FROM jsonb_array_elements(v_renglones) WITH ORDINALITY AS e(item, n) ORDER BY e.n) AS x;
    INSERT INTO kiosco.movimientos (id, cliente_id, tipo, monto, detalle, fecha, creado_por, fecha_creacion)
    VALUES (v_id, v_cliente, 'cargo', v_total, left(v_detalle, 200),
      to_char(v_hecha AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD'), v_uid, v_hecha);
  END IF;

  -- Stock: baja solo en los productos que lo tienen cargado y nunca queda en
  -- negativo. Lo que se vende por peso no lleva stock.
  FOR r IN
    SELECT p.id, p.cantidad AS habia, sum(x.cantidad) AS vendido
    FROM jsonb_to_recordset(v_renglones) AS x(producto_id text, cantidad numeric, por_peso boolean)
    JOIN kiosco.productos p ON p.id = x.producto_id
    WHERE NOT COALESCE(x.por_peso, false) AND NOT p.por_peso AND p.cantidad > 0
    GROUP BY p.id, p.cantidad ORDER BY p.id
  LOOP
    UPDATE kiosco.productos p SET cantidad = GREATEST(0, p.cantidad - r.vendido) WHERE p.id = r.id;
    v_bajo := LEAST(r.habia, r.vendido);
    v_descontado := v_descontado || jsonb_build_object(r.id, v_bajo);
  END LOOP;
  IF v_descontado <> '{}'::jsonb THEN
    UPDATE kiosco.ventas SET descontado = v_descontado WHERE id = v_id;
  END IF;
  RETURN jsonb_build_object('resultado', 'guardada', 'estado', kiosco.caja_estado());
END;
$$;

-- Anula una venta: sale de la caja (o de la cuenta del cliente) y vuelve el stock.
CREATE FUNCTION kiosco.venta_anular(p_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := kiosco_private.caja_exigir_miembro();
  v kiosco.ventas;
BEGIN
  SELECT * INTO v FROM kiosco.ventas WHERE id = p_id FOR UPDATE;
  IF v.id IS NULL THEN
    RETURN jsonb_build_object('resultado', 'no_existe', 'estado', kiosco.caja_estado());
  END IF;
  IF v.anulada_en IS NULL THEN
    UPDATE kiosco.ventas SET anulada_en = kiosco_private.caja_ahora() WHERE id = p_id;
    IF v.cliente_id IS NULL THEN
      PERFORM kiosco.caja_corregir(p_id, NULL, true);
    ELSE
      DELETE FROM kiosco.movimientos WHERE id = p_id AND tipo = 'cargo';
    END IF;
    UPDATE kiosco.productos p SET cantidad = COALESCE(p.cantidad, 0) + d.value::numeric
    FROM jsonb_each_text(v.descontado) AS d WHERE p.id = d.key;
  END IF;
  RETURN jsonb_build_object('resultado', 'anulada', 'estado', kiosco.caja_estado());
END;
$$;

-- Igual que antes, más "venta": true en los ingresos que salieron de un ticket,
-- para que la Caja muestre el detalle y se anulen desde Ventas.
CREATE OR REPLACE FUNCTION kiosco.caja_estado(p_todo boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH c AS (
    SELECT * FROM kiosco.cajas ORDER BY (cerrada_en IS NULL) DESC, fecha DESC LIMIT 1
  ), r AS MATERIALIZED (
    SELECT x.*, EXISTS (SELECT 1 FROM kiosco.ventas v WHERE v.id = x.id) AS venta,
      row_number() OVER (ORDER BY x.anotado_en DESC, x.id) AS n
    FROM c CROSS JOIN LATERAL kiosco_private.caja_renglones(c.id) AS x
  )
  SELECT jsonb_build_object(
    'caja', (SELECT jsonb_build_object('id', c.id, 'fecha', c.fecha,
               'abierta_en', c.abierta_en, 'cerrada_en', c.cerrada_en) FROM c),
    'total', COALESCE(sum(r.monto) FILTER (WHERE r.anulado_en IS NULL), 0),
    'cantidad', count(*) FILTER (WHERE r.anulado_en IS NULL),
    'completo', count(*) <= 30 OR p_todo,
    'ingresos', COALESCE(jsonb_agg(to_jsonb(r) - 'n' ORDER BY r.n) FILTER (WHERE p_todo OR r.n <= 30), '[]'::jsonb)
  )
  FROM r
$$;

REVOKE ALL ON FUNCTION
  kiosco_private.caja_para_venta(timestamptz, text),
  kiosco.venta_guardar(jsonb),
  kiosco.venta_anular(text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION kiosco.venta_guardar(jsonb), kiosco.venta_anular(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
