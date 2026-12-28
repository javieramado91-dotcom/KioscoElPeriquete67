// =============================================================
//  UTILIDADES DE CÓDIGO DE BARRAS
// -------------------------------------------------------------
//  Un mismo producto puede leerse como UPC (12 números) o como
//  EAN (13, con un 0 adelante) según el celular. Acá se comparan
//  de forma pareja y se descartan las lecturas mal hechas.
// =============================================================

/** Saca espacios y guiones de un código escrito o escaneado. */
export function limpiarCodigo(codigo) {
  return String(codigo ?? "").trim().replace(/[\s-]/g, "");
}

/** Clave para comparar: ignora los ceros de adelante en códigos numéricos. */
export function claveCodigo(codigo) {
  const c = limpiarCodigo(codigo);
  return /^\d+$/.test(c) ? c.replace(/^0+/, "") : c.toUpperCase();
}

export function mismoCodigo(a, b) {
  const clave = claveCodigo(a);
  return clave !== "" && clave === claveCodigo(b);
}

/** Verifica el último número (dígito de control) de EAN-8, UPC-A y EAN-13. */
export function digitoControlValido(codigo) {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(codigo)) return false;
  const nums = [...codigo].map(Number);
  const control = nums.pop();
  const suma = nums.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (suma % 10)) % 10 === control;
}

/** ¿Lo que escribió parece un código de barras y no un nombre? */
export function pareceCodigo(texto) {
  return /^\d{8,14}$/.test(limpiarCodigo(texto));
}
