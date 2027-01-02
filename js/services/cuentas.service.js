// Clientes, fiados, pagos y pizarra de novedades de kiosco.
// Los saldos los calcula la base (vista kiosco.cuentas).

import { supabase } from "../supabase/supabase-config.js";
import { exigirFila, resultadoSupabase } from "./supabase-result.js";

const COL_CLIENTES = "clientes";
const COL_MOV = "movimientos";
const COL_NOTAS = "notas";
const COL_CUENTAS = "cuentas";
const COLUMNAS_CUENTAS =
  "id,nombre,telefono,notas,archivado,fecha_creacion,fiado,pagado,saldo,movimientos,ultimo_movimiento,ultimo_pago,anotaciones";
const COLUMNAS_MOV =
  "id,cliente_id,tipo,monto,detalle,fecha,medio,corregido_en,monto_original,creado_por,fecha_creacion";
const COLUMNAS_NOTAS = "id,cliente_id,texto,hecho,creado_por,fecha_creacion";

const elegir = (campos, cambios) =>
  Object.fromEntries(campos.filter((c) => Object.hasOwn(cambios, c)).map((c) => [c, cambios[c]]));

// Si se corta internet justo al guardar, no se sabe si llegó. Como el id lo pone
// la pantalla, al reintentar la base contesta "ya está" (23505): quedó guardado.
async function guardarUnaVez(consulta) {
  try {
    await resultadoSupabase(consulta);
  } catch (error) {
    if (error?.code !== "23505") throw error;
  }
}

// ---------- Cuentas y clientes ----------

/** Todos los clientes con su saldo: positivo = debe, negativo = a favor. */
export async function listarSaldos() {
  return resultadoSupabase(supabase.from(COL_CUENTAS).select(COLUMNAS_CUENTAS).order("nombre"));
}

export async function agregarCliente({ id, nombre, telefono, notas, uid }) {
  return guardarUnaVez(
    supabase.from(COL_CLIENTES).insert({
      id,
      nombre: (nombre || "").trim(),
      telefono: (telefono || "").trim(),
      notas: (notas || "").trim(),
      creado_por: uid,
    }),
  );
}

export async function actualizarCliente(id, cambios) {
  const fila = await resultadoSupabase(
    supabase
      .from(COL_CLIENTES)
      .update(elegir(["nombre", "telefono", "notas", "archivado"], cambios))
      .eq("id", id)
      .select("id")
      .maybeSingle(),
  );
  return exigirFila(fila);
}

export async function eliminarCliente(id) {
  const fila = await resultadoSupabase(
    supabase.from(COL_CLIENTES).delete().eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}

// ---------- Fiados y pagos ----------

/** Movimientos de un cliente, del más nuevo al más viejo, de a tandas. */
export async function listarMovimientosDeCliente(clienteId, { desde = 0, cantidad = 30 } = {}) {
  return resultadoSupabase(
    supabase
      .from(COL_MOV)
      .select(COLUMNAS_MOV)
      .eq("cliente_id", clienteId)
      .order("fecha", { ascending: false })
      .order("fecha_creacion", { ascending: false })
      .order("id")
      .range(desde, desde + cantidad - 1),
  );
}

/**
 * Pagos anotados en un rato (para la caja del día). Lo fiado no entra: no es
 * plata que entró. `hasta` vacío = hasta ahora. Los pagos viven solo acá; la
 * caja los lee, así no se cuentan dos veces y las correcciones se ven solas.
 */
export async function listarPagosEntre(desde, hasta = null) {
  let consulta = supabase
    .from(COL_MOV)
    .select(COLUMNAS_MOV)
    .eq("tipo", "pago")
    .gte("fecha_creacion", desde);
  if (hasta) consulta = consulta.lt("fecha_creacion", hasta);
  return resultadoSupabase(consulta.order("fecha_creacion"));
}

export async function agregarMovimiento({ id, cliente_id, tipo, monto, detalle, fecha, medio, uid }) {
  const pago = tipo === "pago";
  return guardarUnaVez(
    supabase.from(COL_MOV).insert({
      id,
      cliente_id,
      tipo: pago ? "pago" : "cargo",
      monto,
      detalle: (detalle || "").trim(),
      fecha,
      medio: pago ? medio || "efectivo" : null,
      creado_por: uid,
    }),
  );
}

export async function corregirMovimiento(id, cambios) {
  const fila = await resultadoSupabase(
    supabase
      .from(COL_MOV)
      .update(elegir(["tipo", "monto", "detalle", "fecha", "medio"], cambios))
      .eq("id", id)
      .select("id")
      .maybeSingle(),
  );
  return exigirFila(fila);
}

export async function eliminarMovimiento(id) {
  const fila = await resultadoSupabase(
    supabase.from(COL_MOV).delete().eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}

// ---------- Pizarra ----------

export async function listarNotasDeCliente(clienteId) {
  return resultadoSupabase(
    supabase
      .from(COL_NOTAS)
      .select(COLUMNAS_NOTAS)
      .eq("cliente_id", clienteId)
      .order("fecha_creacion", { ascending: false }),
  );
}

export async function agregarNota({ cliente_id, texto, uid }) {
  return resultadoSupabase(
    supabase
      .from(COL_NOTAS)
      .insert({ cliente_id, texto: (texto || "").trim(), hecho: false, creado_por: uid })
      .select(COLUMNAS_NOTAS)
      .single(),
  );
}

export async function actualizarNota(id, cambios) {
  const fila = await resultadoSupabase(
    supabase.from(COL_NOTAS).update(elegir(["texto", "hecho"], cambios)).eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}

export async function eliminarNota(id) {
  const fila = await resultadoSupabase(
    supabase.from(COL_NOTAS).delete().eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}
