// Cuentas de un ticket. Sin pantalla ni base: se prueban solas (tests/venta.test.js).
//
// Un renglón: { producto_id, nombre, por_peso, cantidad, precio, importe }
//   por unidad: cantidad en unidades, precio de cada una.
//   por peso:   cantidad en gramos, precio del kilo.
// La plata se suma en centavos enteros para no arrastrar errores de decimales.

import { formatearMoneda } from "./format.js";

const centavos = (n) => Math.round((Number(n) || 0) * 100);
const MAXIMO_GRAMOS = 99999;

/**
 * Lee un peso como sale de la balanza o como se dice: "237" y "0,237" son 237
 * gramos; "1,5" es un kilo y medio. Un solo número ("2") son kilos: nadie pesa
 * dos gramos. Devuelve gramos, o NaN si no se entiende.
 */
export function leerPeso(texto) {
  const t = String(texto ?? "").trim();
  let gramos = NaN;
  if (/^\d$/.test(t)) gramos = Number(t) * 1000;
  else if (/^\d{2,6}$/.test(t)) gramos = Number(t);
  else if (/^\d{0,2}[.,]\d{1,3}$/.test(t)) gramos = Math.round(Number(t.replace(",", ".")) * 1000);
  return gramos > 0 && gramos <= MAXIMO_GRAMOS ? gramos : NaN;
}

/** 237 -> "237 g" · 1250 -> "1,25 kg" */
export const textoPeso = (gramos) =>
  (gramos < 1000 ? `${gramos} g` : `${String(gramos / 1000).replace(".", ",")} kg`);

/** Por peso se redondea al peso entero; por unidad, exacto. */
export function importeDe({ por_peso, cantidad, precio }) {
  return por_peso ? Math.round((cantidad * centavos(precio)) / 100000) : (cantidad * centavos(precio)) / 100;
}
/** Cuántos gramos son "$2000 de jamón". */
export const gramosPor = (importe, precioKilo) => Math.round((importe / precioKilo) * 1000);

/** Los $100 de abajo y de arriba: 2844 -> [2800, 2900]. Vacío si ya es redondo. */
export const redondeos = (importe) =>
  (importe % 100 ? [Math.floor(importe / 100) * 100, Math.ceil(importe / 100) * 100].filter(Boolean) : []);

/** `importe` si se vendió por plata ("$2000 de jamón") o se redondeó: ese monto manda. */
export function renglonDe(producto, cantidad, importe = null) {
  const r = { producto_id: producto.id, nombre: producto.nombre, por_peso: Boolean(producto.por_peso), cantidad, precio: Number(producto.precio) };
  return { ...r, importe: importe ?? importeDe(r) };
}
export const renglonSuelto = (importe, nombre = "Varios") =>
  ({ producto_id: null, nombre, por_peso: false, cantidad: 1, precio: importe, importe });

/** Suma un renglón al final. Lo mismo por unidad se junta: 2 × $1.200. */
export function sumarRenglon(renglones, nuevo) {
  const igual = !nuevo.por_peso && nuevo.producto_id
    && renglones.find((r) => r.producto_id === nuevo.producto_id && r.precio === nuevo.precio && !r.por_peso);
  if (!igual) return [...renglones, nuevo];
  const junto = { ...igual, cantidad: igual.cantidad + nuevo.cantidad };
  return [...renglones.filter((r) => r !== igual), { ...junto, importe: importeDe(junto) }];
}

export const totalDe = (renglones) => renglones.reduce((s, r) => s + centavos(r.importe), 0) / 100;

/** "2 × $ 1.200" · "237 g a $ 12.000 el kilo" · "" si es uno solo. */
export function textoCantidad({ por_peso, cantidad, precio, importe }) {
  if (por_peso) {
    // Por plata, los gramos salen de una cuenta: una diferencia de menos de un gramo no es un redondeo.
    const redondeado = importe != null && Math.abs(importe - importeDe({ por_peso, cantidad, precio })) > precio / 1000;
    return `${textoPeso(cantidad)} a ${formatearMoneda(precio)} el kilo${redondeado ? ", redondeado" : ""}`;
  }
  return cantidad === 1 ? "" : `${cantidad} × ${formatearMoneda(precio)}`;
}

/** Con qué billetes puede pagar y cuánto hay que darle: [[10000, 2700], ...] */
export function vueltos(total) {
  const pagos = [1000, 10000, 20000]
    .map((billete) => Math.ceil(total / billete) * billete)
    .filter((pago, i, todos) => pago > total && todos.indexOf(pago) === i);
  return pagos.map((pago) => [pago, (centavos(pago) - centavos(total)) / 100]);
}

/** Letras cortas para nombrar un ticket; salen del id, así existen sin internet. */
export const codigoTicket = (id) => id.replaceAll("-", "").slice(0, 5).toUpperCase();
