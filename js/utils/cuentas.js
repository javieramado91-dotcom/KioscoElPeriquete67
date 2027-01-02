// Cálculos de cuentas corrientes. Sin pantalla ni base: se prueban solos
// (tests/cuentas.test.js).

const centavos = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** "debe", "favor" (pagó de más) o "aldia". */
export function estadoDeSaldo(saldo) {
  const n = centavos(saldo);
  return n > 0 ? "debe" : n < 0 ? "favor" : "aldia";
}

/**
 * Un importe como lo escribe cualquiera: 1500 · 1.500 · 1500,50 · 1.500,50.
 * El teclado numérico de la PC pone punto en vez de coma, así que "1500.50"
 * también son mil quinientos con cincuenta (y no ciento cincuenta mil).
 * Si no se entiende devuelve NaN, para preguntar en vez de adivinar.
 */
function importe(texto) {
  const t = texto.replace(/[\s$]/g, "");
  if (/^\d+(,\d{1,2})?$/.test(t)) return Number(t.replace(",", "."));
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) return Number(t.replaceAll(".", "").replace(",", "."));
  if (/^\d+\.\d{1,2}$/.test(t)) return Number(t);
  return NaN;
}

/** Suma lo escrito: "1200+800+350" -> 2350. Un "+" suelto al final no molesta. */
export function sumarImportes(texto) {
  const partes = String(texto ?? "").split("+").map((p) => p.trim()).filter(Boolean);
  if (!partes.length) return NaN;
  const total = partes.reduce((suma, p) => suma + importe(p), 0);
  return Number.isNaN(total) ? NaN : centavos(total);
}

/** Lo que un movimiento le suma (fiado) o le resta (pago) a la deuda. */
export const efecto = (m) => (m.tipo === "pago" ? -1 : 1) * (Number(m.monto) || 0);

/** Cuánto debía después de cada movimiento. Van del más nuevo al más viejo. */
export function conSaldo(movimientos, saldoActual) {
  let saldo = centavos(saldoActual);
  return movimientos.map((m) => {
    const fila = { ...m, saldo };
    saldo = centavos(saldo - efecto(m));
    return fila;
  });
}

/** Para buscar sin importar mayúsculas ni acentos. */
export const normalizar = (texto) =>
  String(texto ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/**
 * Número para wa.me: 549 + característica + número (10 dígitos). Devuelve null
 * si no se puede armar con seguridad, para no abrir el chat de otra persona.
 */
export function numeroWhatsApp(telefono) {
  let d = String(telefono ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (d.startsWith("54") && d.length >= 12) d = d.slice(2);
  if (d.startsWith("9") && d.length === 11) d = d.slice(1);
  d = d.replace(/^0/, "");
  // El 15 va después de la característica, que tiene de 2 a 4 números.
  if (d.length === 12) d = d.replace(/^(11|\d{3,4}?)15(?=\d{6,8}$)/, "$1");
  return d.length === 10 ? `549${d}` : null;
}
