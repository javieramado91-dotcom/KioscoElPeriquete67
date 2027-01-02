// Reglas de la caja que no dependen de la pantalla ni de la base.

import { sumarImportes } from "./cuentas.js";
import { hoyISO } from "./format.js";

// Hasta esta hora sigue valiendo la caja de ayer: se suele cerrar de madrugada.
export const FIN_MADRUGADA = 6;

const TOPE = 9999999;

/**
 * Lee un importe escrito a mano. Acepta sumas ("1500+800") y puntos de miles.
 * Devuelve { monto } o { error }; con el campo vacío, {}.
 */
export function leerImporte(texto) {
  const escrito = String(texto ?? "").replace(/[\s$]/g, "");
  if (!escrito.replaceAll("+", "")) return {};
  // La pistola escribe el código y Enter: nunca tiene que quedar como plata.
  if (escrito.split("+").some((parte) => /^(\d{8,}|0\d+)$/.test(parte))) {
    return { error: "Eso parece un código de barras, no un importe.", codigo: true };
  }
  const monto = sumarImportes(escrito);
  if (Number.isNaN(monto)) return { error: "No entiendo ese importe. Escribilo así: 1500" };
  if (monto <= 0) return { error: "El importe tiene que ser mayor a 0." };
  if (monto > TOPE) return { error: "Ese importe es demasiado grande. Revisalo." };
  return { monto };
}

/**
 * En qué está la caja: "para_abrir" | "abierta" | "vencida" (quedó abierta de
 * otro día) | "cerrada" (la de hoy ya se cerró).
 */
export function situacionCaja(caja, ahora = new Date()) {
  const hoy = hoyISO(ahora);
  const madrugada = ahora.getHours() < FIN_MADRUGADA;
  const ayer = hoyISO(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - 1, 12));
  const vigente = caja && (caja.fecha >= hoy || (madrugada && caja.fecha === ayer));
  const estado = !caja || (caja.cerrada_en && !vigente) ? "para_abrir"
    : caja.cerrada_en ? "cerrada"
    : vigente ? "abierta" : "vencida";
  return { estado, hoy, ayer, madrugada };
}
