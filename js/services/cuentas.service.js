// Clientes, movimientos y pizarra de novedades de kiosco.

import { supabase } from "../supabase/supabase-config.js";
import { exigirFila, resultadoSupabase } from "./supabase-result.js";

const COL_CLIENTES = "clientes";
const COL_MOV = "movimientos";
const COL_NOTAS = "notas";
const COLUMNAS_CLIENTES = "id,nombre,telefono,notas,creado_por,fecha_creacion";
const COLUMNAS_MOV = "id,cliente_id,tipo,monto,detalle,fecha,creado_por,fecha_creacion";
const COLUMNAS_NOTAS = "id,cliente_id,texto,hecho,creado_por,fecha_creacion";

export async function listarClientes() {
  return resultadoSupabase(
    supabase.from(COL_CLIENTES).select(COLUMNAS_CLIENTES).order("nombre"),
  );
}

export async function agregarCliente({ nombre, telefono, notas, uid }) {
  return resultadoSupabase(
    supabase
      .from(COL_CLIENTES)
      .insert({
        nombre: (nombre || "").trim(),
        telefono: (telefono || "").trim(),
        notas: (notas || "").trim(),
        creado_por: uid,
      })
      .select(COLUMNAS_CLIENTES)
      .single(),
  );
}

export async function actualizarCliente(id, cambios) {
  const payload = Object.fromEntries(
    ["nombre", "telefono", "notas"]
      .filter((campo) => Object.hasOwn(cambios, campo))
      .map((campo) => [campo, cambios[campo]]),
  );
  const fila = await resultadoSupabase(
    supabase
      .from(COL_CLIENTES)
      .update(payload)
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

export async function listarMovimientos() {
  return resultadoSupabase(supabase.from(COL_MOV).select(COLUMNAS_MOV));
}

export async function listarMovimientosDeCliente(clienteId) {
  const rows = await resultadoSupabase(
    supabase.from(COL_MOV).select(COLUMNAS_MOV).eq("cliente_id", clienteId),
  );
  return rows.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
}

export async function agregarMovimiento({ cliente_id, tipo, monto, detalle, fecha, uid }) {
  return resultadoSupabase(
    supabase
      .from(COL_MOV)
      .insert({
        cliente_id,
        tipo: tipo === "pago" ? "pago" : "cargo",
        monto: Math.max(0, Number(monto) || 0),
        detalle: (detalle || "").trim(),
        fecha: (fecha || "").trim(),
        creado_por: uid,
      })
      .select(COLUMNAS_MOV)
      .single(),
  );
}

export async function eliminarMovimiento(id) {
  const fila = await resultadoSupabase(
    supabase.from(COL_MOV).delete().eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}

export async function listarNotas() {
  return resultadoSupabase(supabase.from(COL_NOTAS).select(COLUMNAS_NOTAS));
}

export async function agregarNota({ cliente_id, texto, uid }) {
  return resultadoSupabase(
    supabase
      .from(COL_NOTAS)
      .insert({
        cliente_id,
        texto: (texto || "").trim(),
        hecho: false,
        creado_por: uid,
      })
      .select(COLUMNAS_NOTAS)
      .single(),
  );
}

export async function actualizarNota(id, cambios) {
  const payload = Object.fromEntries(
    ["texto", "hecho"]
      .filter((campo) => Object.hasOwn(cambios, campo))
      .map((campo) => [campo, cambios[campo]]),
  );
  const fila = await resultadoSupabase(
    supabase.from(COL_NOTAS).update(payload).eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}

export async function eliminarNota(id) {
  const fila = await resultadoSupabase(
    supabase.from(COL_NOTAS).delete().eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}

/** Todo lo de cuentas junto. Inicio y Cuentas comparten la misma copia guardada ("cuentas"). */
export const listarCuentas = () => Promise.all([listarClientes(), listarMovimientos(), listarNotas()]);

export function calcularSaldos(movimientos) {
  const saldos = {};
  movimientos.forEach((m) => {
    const signo = m.tipo === "pago" ? -1 : 1;
    saldos[m.cliente_id] = (saldos[m.cliente_id] || 0) + signo * (Number(m.monto) || 0);
  });
  return saldos;
}
