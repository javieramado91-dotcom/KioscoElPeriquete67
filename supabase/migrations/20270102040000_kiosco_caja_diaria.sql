-- Caja diaria: abrir, anotar lo que paga cada cliente y cerrar.
-- Solo agrega: dos tablas y funciones nuevas. No cambia tablas, permisos ni
-- datos existentes. Al cerrar, el total queda en kiosco.ganancias con el
-- formato de siempre (una fila por día, id = fecha AAAA-MM-DD).
-- Los pagos de cuentas corrientes se leen de kiosco.movimientos, no se copian:
-- así no se cuentan dos veces y una corrección allá se ve acá.
-- Para volver atrás: supabase/reversiones/20270102040000_kiosco_caja_diaria.sql

CREATE TABLE kiosco.cajas (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  -- Día en que se abrió: ahí van los ingresos aunque se cierre de madrugada.
  fecha text NOT NULL UNIQUE CHECK (fecha ~ '^\d{4}-\d{2}-\d{2}$'),
  abierta_en timestamptz NOT NULL DEFAULT now(),
  abierta_por text,
  cerrada_en timestamptz,
  cerrada_por text,
  total numeric(14, 2)
);
-- Una sola caja abierta a la vez.
CREATE UNIQUE INDEX cajas_una_abierta_idx ON kiosco.cajas ((true)) WHERE cerrada_en IS NULL;

CREATE TABLE kiosco.caja_ingresos (
  -- Lo genera el equipo: reintentar el mismo envío no lo duplica.
  id text PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
  caja_id text NOT NULL REFERENCES kiosco.cajas (id),
  monto numeric(12, 2) NOT NULL CHECK (monto > 0 AND monto < 100000000),
  anotado_en timestamptz NOT NULL DEFAULT now(),
  anulado_en timestamptz,
  creado_por text,
  fecha_creacion timestamptz NOT NULL DEFAULT now(),
  modificado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX caja_ingresos_caja_idx ON kiosco.caja_ingresos (caja_id, anotado_en DESC);

ALTER TABLE kiosco.cajas ENABLE ROW LEVEL SECURITY;
ALTER TABLE kiosco.caja_ingresos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON kiosco.cajas, kiosco.caja_ingresos FROM PUBLIC, anon, authenticated;

-- La app solo lee las tablas; todo cambio pasa por las funciones de abajo.
CREATE POLICY cajas_select_miembros ON kiosco.cajas
  FOR SELECT TO authenticated USING ((SELECT kiosco_private.es_miembro_activo()));
CREATE POLICY caja_ingresos_select_miembros ON kiosco.caja_ingresos
  FOR SELECT TO authenticated USING ((SELECT kiosco_private.es_miembro_activo()));
GRANT SELECT ON kiosco.cajas, kiosco.caja_ingresos TO authenticated;
GRANT ALL PRIVILEGES ON kiosco.cajas, kiosco.caja_ingresos TO service_role;

-- ---------- Ayudas internas (no se exponen) ----------
CREATE FUNCTION kiosco_private.caja_ahora() RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT now() $$;

CREATE FUNCTION kiosco_private.caja_exigir_miembro() RETURNS text
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF NOT kiosco_private.es_miembro_activo() THEN
    RAISE EXCEPTION 'Tu usuario no tiene permiso para usar la caja.' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT auth.jwt()) ->> 'sub';
END;
$$;

-- Todo lo que entró en una caja: lo anotado más los pagos de cuentas
-- corrientes de ese día (hasta que se cerró o, si sigue abierta, las 6 del
-- día siguiente).
CREATE FUNCTION kiosco_private.caja_renglones(p_caja_id text)
RETURNS TABLE (id text, monto numeric, anotado_en timestamptz, anulado_en timestamptz, cliente_id text, cliente text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT i.id, i.monto, i.anotado_en, i.anulado_en, NULL::text, NULL::text
  FROM kiosco.caja_ingresos AS i
  WHERE i.caja_id = p_caja_id
  UNION ALL
  SELECT m.id, m.monto, m.fecha_creacion, NULL::timestamptz, m.cliente_id, COALESCE(k.nombre, '')
  FROM kiosco.cajas AS c
  CROSS JOIN LATERAL (
    SELECT (c.fecha || ' 06:00')::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AS amanecer
  ) AS d
  JOIN kiosco.movimientos AS m
    ON m.tipo = 'pago' AND m.monto > 0
    AND m.fecha_creacion >= LEAST(c.abierta_en, d.amanecer)
    AND m.fecha_creacion < LEAST(c.cerrada_en, d.amanecer + interval '1 day')
  LEFT JOIN kiosco.clientes AS k ON k.id = m.cliente_id
  WHERE c.id = p_caja_id
$$;

CREATE FUNCTION kiosco_private.caja_sumar(p_caja_id text) RETURNS numeric
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT COALESCE(sum(r.monto), 0)
  FROM kiosco_private.caja_renglones(p_caja_id) AS r
  WHERE r.anulado_en IS NULL
$$;

-- Lleva el total a ganancias. Una fila es "de la caja" si tiene su marca en
-- datos_origen; las cargadas a mano no se tocan salvo p_reemplazar.
CREATE FUNCTION kiosco_private.caja_llevar_a_ganancias(
  p_caja kiosco.cajas, p_total numeric, p_uid text, p_reemplazar boolean DEFAULT false
) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  g kiosco.ganancias;
BEGIN
  SELECT * INTO g FROM kiosco.ganancias WHERE fecha = p_caja.fecha FOR UPDATE;
  IF NOT FOUND THEN
    IF p_total > 0 THEN
      INSERT INTO kiosco.ganancias (id, fecha, monto, observacion, creado_por, datos_origen)
      VALUES (p_caja.fecha, p_caja.fecha, trim_scale(p_total), '', p_uid,
              jsonb_build_object('caja_id', p_caja.id));
    END IF;
  ELSIF g.datos_origen ->> 'caja_id' = p_caja.id THEN
    IF p_total > 0 THEN
      UPDATE kiosco.ganancias SET monto = trim_scale(p_total) WHERE id = g.id;
    ELSIF g.datos_origen ? 'monto_a_mano' THEN
      UPDATE kiosco.ganancias
      SET monto = (g.datos_origen ->> 'monto_a_mano')::numeric,
          datos_origen = g.datos_origen - 'caja_id' - 'monto_a_mano'
      WHERE id = g.id;
    ELSE
      DELETE FROM kiosco.ganancias WHERE id = g.id;
    END IF;
  ELSIF p_reemplazar AND p_total > 0 THEN
    UPDATE kiosco.ganancias
    SET monto = trim_scale(p_total),
        datos_origen = g.datos_origen
          || jsonb_build_object('caja_id', p_caja.id, 'monto_a_mano', g.monto)
    WHERE id = g.id;
  END IF;
END;
$$;

-- Si la caja ya estaba cerrada, una corrección actualiza su total y la ganancia.
CREATE FUNCTION kiosco_private.caja_recalcular(p_caja kiosco.cajas, p_uid text) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_total numeric := kiosco_private.caja_sumar(p_caja.id);
BEGIN
  IF p_caja.cerrada_en IS NULL THEN RETURN; END IF;
  UPDATE kiosco.cajas SET total = v_total WHERE id = p_caja.id;
  PERFORM kiosco_private.caja_llevar_a_ganancias(p_caja, v_total, p_uid);
END;
$$;

-- ---------- Lo que usa la pantalla ----------
-- La caja abierta o, si no hay, la última; con sus renglones más recientes
-- (todos, si p_todo).
CREATE FUNCTION kiosco.caja_estado(p_todo boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH c AS (
    SELECT * FROM kiosco.cajas ORDER BY (cerrada_en IS NULL) DESC, fecha DESC LIMIT 1
  ), r AS MATERIALIZED (
    SELECT x.*, row_number() OVER (ORDER BY x.anotado_en DESC, x.id) AS n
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

-- Abre la caja de hoy; si ese día ya se había cerrado, la vuelve a abrir.
-- p_ayer vale solo antes de las 6, para quien sigue trabajando de madrugada.
CREATE FUNCTION kiosco.caja_abrir(p_ayer boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := kiosco_private.caja_exigir_miembro();
  v_local timestamp := kiosco_private.caja_ahora() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_fecha text := to_char(v_local - CASE WHEN p_ayer AND extract(hour FROM v_local) < 6
                                         THEN interval '1 day' ELSE interval '0' END, 'YYYY-MM-DD');
  v_abierta text;
BEGIN
  -- La PC y el celular pueden abrir a la vez: se atienden de a uno.
  PERFORM pg_advisory_xact_lock(hashtext('kiosco.caja_abrir'));
  SELECT fecha INTO v_abierta FROM kiosco.cajas WHERE cerrada_en IS NULL;
  IF v_abierta IS NOT NULL AND v_abierta <> v_fecha THEN
    RETURN jsonb_build_object('resultado', 'hay_otra_abierta', 'estado', kiosco.caja_estado());
  END IF;
  IF v_abierta IS NULL THEN
    INSERT INTO kiosco.cajas (fecha, abierta_en, abierta_por)
    VALUES (v_fecha, kiosco_private.caja_ahora(), v_uid)
    ON CONFLICT (fecha) DO UPDATE SET cerrada_en = NULL, cerrada_por = NULL, total = NULL;
  END IF;
  RETURN jsonb_build_object('resultado', 'abierta', 'estado', kiosco.caja_estado());
END;
$$;

-- Anota un ingreso. Si llega tarde (se anotó sin internet y otro equipo
-- cerró), igual se suma a su día.
CREATE FUNCTION kiosco.caja_anotar(
  p_id text, p_caja_id text, p_monto numeric, p_anotado_en timestamptz DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := kiosco_private.caja_exigir_miembro();
  v_ahora timestamptz := kiosco_private.caja_ahora();
  c kiosco.cajas;
  v_nuevo text;
BEGIN
  SELECT * INTO c FROM kiosco.cajas WHERE id = p_caja_id FOR UPDATE;
  IF c.id IS NULL THEN
    RETURN jsonb_build_object('resultado', 'sin_caja', 'estado', kiosco.caja_estado());
  END IF;

  INSERT INTO kiosco.caja_ingresos (id, caja_id, monto, anotado_en, creado_por)
  VALUES (p_id, c.id, p_monto,
          -- Reloj del equipo mal puesto: vale la hora del servidor.
          CASE WHEN p_anotado_en BETWEEN c.abierta_en - interval '1 day' AND v_ahora + interval '5 minutes'
               THEN p_anotado_en ELSE v_ahora END,
          v_uid)
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_nuevo;
  IF v_nuevo IS NOT NULL THEN
    PERFORM kiosco_private.caja_recalcular(c, v_uid);
  END IF;
  RETURN jsonb_build_object('resultado', CASE WHEN c.cerrada_en IS NULL THEN 'anotado' ELSE 'anotado_tarde' END,
    'fecha', c.fecha, 'estado', kiosco.caja_estado());
END;
$$;

-- Cambia el importe de un ingreso o lo quita / vuelve a poner.
CREATE FUNCTION kiosco.caja_corregir(
  p_id text, p_monto numeric DEFAULT NULL, p_quitar boolean DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := kiosco_private.caja_exigir_miembro();
  c kiosco.cajas;
BEGIN
  SELECT x.* INTO c FROM kiosco.cajas x
  WHERE x.id = (SELECT i.caja_id FROM kiosco.caja_ingresos i WHERE i.id = p_id)
  FOR UPDATE;
  UPDATE kiosco.caja_ingresos SET
    monto = COALESCE(p_monto, monto),
    anulado_en = CASE WHEN p_quitar IS NULL THEN anulado_en
                      WHEN p_quitar THEN COALESCE(anulado_en, kiosco_private.caja_ahora()) END,
    modificado_en = kiosco_private.caja_ahora()
  WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('resultado', 'no_existe', 'estado', kiosco.caja_estado());
  END IF;
  PERFORM kiosco_private.caja_recalcular(c, v_uid);
  RETURN jsonb_build_object('resultado', 'corregido', 'fecha', c.fecha, 'estado', kiosco.caja_estado());
END;
$$;

-- Cierra la caja y deja el total como ganancia de su día.
--   p_total   lo que se vio en pantalla; si otro equipo sumó algo, avisa.
--   p_si_hay  qué hacer si ese día ya tenía una ganancia cargada a mano:
--             NULL = preguntar, 'caja' = dejar la de la caja, 'mano' = no tocarla.
CREATE FUNCTION kiosco.caja_cerrar(
  p_caja_id text, p_total numeric, p_si_hay text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := kiosco_private.caja_exigir_miembro();
  c kiosco.cajas;
  v_total numeric;
  v_a_mano numeric;
BEGIN
  SELECT * INTO c FROM kiosco.cajas WHERE id = p_caja_id FOR UPDATE;
  IF c.id IS NULL THEN
    RAISE EXCEPTION 'No encuentro esa caja.' USING ERRCODE = 'P0002';
  END IF;
  v_total := kiosco_private.caja_sumar(c.id);

  IF c.cerrada_en IS NULL THEN
    IF p_total IS DISTINCT FROM v_total THEN
      RETURN jsonb_build_object('resultado', 'cambio', 'total', v_total, 'estado', kiosco.caja_estado());
    END IF;
    SELECT COALESCE(g.monto, 0) INTO v_a_mano FROM kiosco.ganancias g
    WHERE g.fecha = c.fecha AND g.datos_origen ->> 'caja_id' IS DISTINCT FROM c.id;
    IF v_a_mano IS NOT NULL AND v_total > 0 AND v_a_mano <> v_total AND p_si_hay IS NULL THEN
      RETURN jsonb_build_object('resultado', 'ya_cargada', 'a_mano', v_a_mano, 'total', v_total,
        'estado', kiosco.caja_estado());
    END IF;
    UPDATE kiosco.cajas SET cerrada_en = kiosco_private.caja_ahora(), cerrada_por = v_uid, total = v_total
    WHERE id = c.id;
    PERFORM kiosco_private.caja_llevar_a_ganancias(c, v_total, v_uid, 
      COALESCE(p_si_hay = 'caja' OR v_a_mano = v_total, false));
  END IF;
  RETURN jsonb_build_object('resultado', 'cerrada', 'fecha', c.fecha, 'total', v_total, 'estado', kiosco.caja_estado());
END;
$$;

REVOKE ALL ON FUNCTION
  kiosco_private.caja_ahora(),
  kiosco_private.caja_exigir_miembro(),
  kiosco_private.caja_renglones(text),
  kiosco_private.caja_sumar(text),
  kiosco_private.caja_llevar_a_ganancias(kiosco.cajas, numeric, text, boolean),
  kiosco_private.caja_recalcular(kiosco.cajas, text),
  kiosco.caja_estado(boolean),
  kiosco.caja_abrir(boolean),
  kiosco.caja_anotar(text, text, numeric, timestamptz),
  kiosco.caja_corregir(text, numeric, boolean),
  kiosco.caja_cerrar(text, numeric, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  kiosco_private.caja_renglones(text), -- la usa caja_estado con los permisos de quien mira
  kiosco.caja_estado(boolean),
  kiosco.caja_abrir(boolean),
  kiosco.caja_anotar(text, text, numeric, timestamptz),
  kiosco.caja_corregir(text, numeric, boolean),
  kiosco.caja_cerrar(text, numeric, text)
TO authenticated;

NOTIFY pgrst, 'reload schema';
