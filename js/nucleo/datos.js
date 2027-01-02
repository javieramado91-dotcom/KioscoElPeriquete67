// =============================================================
//  DATOS CON MEMORIA
// -------------------------------------------------------------
//  Muestra enseguida lo último que se trajo y, por atrás, pide
//  la versión nueva. Si cambió algo, vuelve a dibujar.
//  La copia vive en sessionStorage: se borra al cerrar la
//  pestaña y al salir de la cuenta.
// =============================================================

const PREFIJO = "periquete:datos:";
const pedidos = new Map(); // clave -> número del último pedido

/** Lo último que se trajo, o null. */
export function copiaDe(clave) {
  try {
    return JSON.parse(sessionStorage.getItem(PREFIJO + clave));
  } catch {
    return null;
  }
}
function guardar(clave, texto) {
  try {
    sessionStorage.setItem(PREFIJO + clave, texto);
  } catch { /* sin espacio: seguimos sin copia */ }
}

export function olvidarDatos() {
  Object.keys(sessionStorage)
    .filter((k) => k.startsWith(PREFIJO))
    .forEach((k) => sessionStorage.removeItem(k));
}

/**
 * @param {string} clave   nombre de la copia ("productos", "ganancias"...)
 * @param {() => Promise}  traer   pide los datos al servidor
 * @param {(datos, esCopia: boolean) => void} pintar
 * @param {AbortSignal} [signal]   se corta si el usuario cambió de pantalla
 * @param {boolean} [refrescar]   después de guardar: no mostrar la copia vieja
 * @returns {Promise<void>} termina cuando llegaron los datos nuevos
 */
export async function conDatos(clave, traer, pintar, { signal, refrescar = false } = {}) {
  const turno = (pedidos.get(clave) || 0) + 1;
  pedidos.set(clave, turno);

  const copia = copiaDe(clave);
  if (copia && !refrescar) pintar(copia, true);

  const datos = await traer();
  // Si mientras tanto salió otro pedido, vale el más nuevo.
  if (pedidos.get(clave) !== turno) return;
  const texto = JSON.stringify(datos);
  const cambio = refrescar || !copia || JSON.stringify(copia) !== texto;
  guardar(clave, texto);
  if (cambio && !signal?.aborted) pintar(datos, false);
}
