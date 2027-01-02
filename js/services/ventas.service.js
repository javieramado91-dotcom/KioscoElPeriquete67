// =============================================================
//  VENTAS (tickets)
// -------------------------------------------------------------
//  Cobrar no espera a internet: la venta queda en este equipo y
//  sube sola, en la misma cola de la caja (caja.service.js). La
//  base la suma a la caja del día o a la cuenta del cliente una
//  sola vez, aunque el envío se repita (kiosco.venta_guardar).
// =============================================================

import { supabase } from "../supabase/supabase-config.js";
import { resultadoSupabase } from "./supabase-result.js";
import { encolarAnulacion, encolarVenta, ventasEnCola } from "./caja.service.js";
import { totalDe } from "../utils/venta.js";

const COLUMNAS = "id,hecha_en,total,renglones,cliente_id,anulada_en";
const CUANTAS = 40;
const hechasAca = new Map(); // las de esta ventana, hasta que vuelvan del servidor

/** `cliente` ({ id, nombre, nuevo }) si va a su cuenta; sin él, está cobrada. */
export function registrarVenta(renglones, cliente = null) {
  const venta = {
    id: crypto.randomUUID(),
    hecha_en: new Date().toISOString(),
    total: totalDe(renglones),
    renglones,
    cliente_id: cliente?.id ?? null,
    cliente_nuevo: cliente?.nuevo ? cliente.nombre : null,
  };
  hechasAca.set(venta.id, { ...venta, anulada_en: null });
  encolarVenta(venta);
  return venta;
}

export function anularVenta(id) {
  const aca = hechasAca.get(id);
  if (aca) aca.anulada_en = new Date().toISOString();
  encolarAnulacion(id);
}

export async function listarVentas() {
  return resultadoSupabase(
    supabase.from("ventas").select(COLUMNAS).order("hecha_en", { ascending: false }).limit(CUANTAS),
  );
}
export async function traerVenta(id) {
  return hechasAca.get(id)
    ?? resultadoSupabase(supabase.from("ventas").select(COLUMNAS).eq("id", id).maybeSingle());
}

/** Las guardadas más las de este equipo que todavía no volvieron, la última primero. */
export function juntarVentas(guardadas) {
  const { ventas: esperan, anuladas } = ventasEnCola();
  const todas = new Map();
  for (const v of [...guardadas, ...hechasAca.values(), ...esperan]) {
    const antes = todas.get(v.id);
    todas.set(v.id, { ...v, anulada_en: antes?.anulada_en ?? v.anulada_en ?? (anuladas.includes(v.id) ? v.hecha_en : null) });
  }
  return [...todas.values()].sort((a, b) => new Date(b.hecha_en) - new Date(a.hecha_en)).slice(0, CUANTAS);
}
