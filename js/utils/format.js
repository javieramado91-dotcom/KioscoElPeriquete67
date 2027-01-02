// =============================================================
//  UTILIDADES DE FORMATO
// -------------------------------------------------------------
//  Funciones puras y reutilizables
//  para formatear fechas y dinero de forma consistente en todo
//  el sistema.
// =============================================================

/**
 * Devuelve la fecha de hoy (o la de `d`) en formato "YYYY-MM-DD" (horario local).
 */
export function hoyISO(d = new Date()) {
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d - offset).toISOString().slice(0, 10);
}

const PESOS = [0, 2].map(
  (decimales) =>
    new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales,
    }),
);

/**
 * Formatea un número como moneda argentina. Los centavos se muestran solo si
 * hay: $ 12.345 o $ 12.345,67.
 */
export function formatearMoneda(valor) {
  const n = Math.round((Number(valor) || 0) * 100) / 100;
  return PESOS[Number.isInteger(n) ? 0 : 1].format(n);
}

/** Número como lo escribe el usuario: coma decimal y sin separador de miles. */
export function montoEditable(valor) {
  return valor == null ? "" : String(valor).replace(".", ",");
}

/**
 * Interpreta lo que escribe el usuario como número (formato argentino:
 * punto = miles, coma = decimal). Ej: "1.500,50" -> 1500.5
 */
export function parsearMonto(texto) {
  if (texto === null || texto === undefined || texto === "") return NaN;
  const limpio = String(texto)
    .replace(/\s/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  return Number(limpio);
}

/**
 * Convierte "YYYY-MM-DD" a un texto legible (19/06/2026).
 */
export function fechaLegible(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Convierte "YYYY-MM-DD" a texto amigable: "jueves 19 de junio de 2026".
 * Si la fecha es hoy, antepone "Hoy · ".
 */
export function fechaFriendly(iso) {
  if (!iso) return "";
  // Forzamos hora local para evitar el corrimiento de un día por UTC.
  const fecha = new Date(iso + "T00:00:00");
  let texto = fecha.toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  // Primera letra en mayúscula ("jueves..." -> "Jueves...").
  texto = texto.charAt(0).toUpperCase() + texto.slice(1);
  return iso === hoyISO() ? `Hoy · ${texto}` : texto;
}

/**
 * Devuelve el nombre del mes (0 = Enero).
 */
export function nombreMes(indice) {
  const meses = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  return meses[indice] ?? "";
}
