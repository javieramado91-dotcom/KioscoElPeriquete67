// =============================================================
//  CAJA DIARIA
// -------------------------------------------------------------
//  Lo que se anota queda primero en este equipo (localStorage) y
//  se sube enseguida. Sin internet, espera acá y se sube solo al
//  volver, aunque se haya cerrado la ventana. Cada anotación lleva
//  su propio id: reintentar nunca la suma dos veces.
//
//  Los cambios pasan por las funciones kiosco.caja_* de la base,
//  que devuelven la caja como quedó. Los pagos de cuentas corrientes
//  los suma la base leyendo kiosco.movimientos: acá no se anotan.
// =============================================================

import { supabase } from "../supabase/supabase-config.js";

const COLA = "periquete:caja:cola";
const COPIA = "periquete:datos:caja"; // con este prefijo se borra al salir de la cuenta
const ESPERA_MAXIMA = 12000;

const leer = (almacen, clave, vacio) => {
  try {
    return JSON.parse(almacen.getItem(clave)) ?? vacio;
  } catch {
    return vacio;
  }
};
const cola = () => leer(localStorage, COLA, []);
const guardarCola = (items) => localStorage.setItem(COLA, JSON.stringify(items));
const cambiarEnCola = (id, cambio) =>
  guardarCola(cola().flatMap((i) => (i.id === id ? cambio(i) ?? [] : i)));

// ---------- Avisos a la pantalla ----------
const oyentes = new Set();
const avisarCambio = () => oyentes.forEach((fn) => fn(verCaja()));
/** Llama a fn(verCaja()) cada vez que cambia algo, hasta que se corte la señal. */
export function alCambiarCaja(fn, senal) {
  oyentes.add(fn);
  senal?.addEventListener("abort", () => oyentes.delete(fn));
}

// ---------- Pedidos, de a uno ----------
// En fila, para que una respuesta vieja no tape a una más nueva.
let ultimo = Promise.resolve();
function enFila(tarea) {
  const turno = ultimo.then(tarea);
  ultimo = turno.catch(() => {});
  return turno;
}

async function pedir(funcion, parametros) {
  const { data, error } = await supabase
    .rpc(funcion, parametros)
    .abortSignal(AbortSignal.timeout(ESPERA_MAXIMA));
  if (error) {
    if (/abort|timeout|timed out/i.test(error.message || "")) throw new Error("fetch: la conexión tardó demasiado");
    throw error;
  }
  return data;
}
const recibir = (estado) => sessionStorage.setItem(COPIA, JSON.stringify(estado));

/** La caja con lo ya guardado más lo que todavía espera en este equipo. */
export function verCaja() {
  const estado = leer(sessionStorage, COPIA, null);
  if (!estado) return null;
  const { caja } = estado;
  const esperando = cola();
  const propios = esperando.filter(
    (i) => i.caja_id === caja?.id && !estado.ingresos.some((x) => x.id === i.id),
  );
  const suman = propios.filter((i) => !i.error && !i.anulado_en);
  const suma = suman.reduce((s, i) => s + i.monto, Number(estado.total));
  return {
    caja,
    total: Math.round(suma * 100) / 100,
    cantidad: estado.cantidad + suman.length,
    ingresos: [...propios.map((i) => ({ ...i, pendiente: true })).reverse(), ...estado.ingresos],
    completo: estado.completo,
    sinSubir: esperando.length,
  };
}

/** Sube lo que espera y trae la caja como está en el servidor. */
export async function actualizarCaja({ todo = false } = {}) {
  await subirPendientes();
  await enFila(async () => recibir(await pedir("caja_estado", { p_todo: todo })));
  avisarCambio();
  return verCaja();
}

// ---------- Anotar ----------
// Rechazo definitivo: el dato no sirve. Lo demás (sin internet, sesión
// vencida, servidor caído) se reintenta.
const esDefinitivo = (error) => /^2[23]/.test(error?.code || "");

async function vaciarCola() {
  for (;;) {
    const item = cola().find((i) => !i.error);
    if (!item) return;
    try {
      const r = await pedir("caja_anotar", {
        p_id: item.id, p_caja_id: item.caja_id, p_monto: item.monto, p_anotado_en: item.anotado_en,
      });
      let { estado } = r;
      if (r.resultado === "sin_caja") {
        cambiarEnCola(item.id, (i) => ({ ...i, error: "Esa caja ya no existe." }));
      } else {
        // Corregida mientras esperaba: pudo haber llegado antes con el importe viejo.
        if (item.cambios) {
          ({ estado } = await pedir("caja_corregir", {
            p_id: item.id, p_monto: item.monto, p_quitar: Boolean(item.anulado_en),
          }));
        }
        // Si se corrigió durante el envío, queda para otra vuelta.
        cambiarEnCola(item.id, (i) => (i.cambios === item.cambios ? null : i));
      }
      recibir(estado);
    } catch (error) {
      if (!esDefinitivo(error)) throw error;
      cambiarEnCola(item.id, (i) => ({ ...i, error: "No se pudo guardar." }));
    }
    avisarCambio();
  }
}

/** Devuelve true si no quedó nada esperando. No falla si no hay internet. */
export async function subirPendientes() {
  if (!cola().some((i) => !i.error)) return true;
  try {
    await enFila(vaciarCola);
    return true;
  } catch (error) {
    console.warn("Anotaciones de la caja en espera:", error);
    return false;
  }
}

/** Anota al instante en la caja que se está viendo. Devuelve el id. */
export function anotarIngreso({ monto, caja_id }) {
  const id = crypto.randomUUID();
  guardarCola([...cola(), { id, caja_id, monto, anotado_en: new Date().toISOString() }]);
  avisarCambio();
  subirPendientes();
  return id;
}

function corregirEnCola(id, { monto, quitar }) {
  cambiarEnCola(id, (i) => ({
    ...i,
    monto: monto ?? i.monto,
    anulado_en: quitar == null ? i.anulado_en : quitar ? new Date().toISOString() : null,
    cambios: (i.cambios || 0) + 1,
    error: undefined,
  }));
  avisarCambio();
  subirPendientes();
}

/** Corrige el importe ({ monto }) o saca / repone la anotación ({ quitar }). */
export async function corregirIngreso(id, { monto = null, quitar = null }) {
  await subirPendientes();
  if (cola().some((i) => i.id === id)) { // sigue sin subir: se corrige acá
    corregirEnCola(id, { monto, quitar });
    return;
  }
  const r = await enFila(() => pedir("caja_corregir", { p_id: id, p_monto: monto, p_quitar: quitar }));
  recibir(r.estado);
  avisarCambio();
  if (r.resultado !== "corregido") throw new Error("Esa anotación ya no está.");
}

// ---------- Abrir y cerrar ----------
export async function abrirCaja({ ayer = false } = {}) {
  const r = await enFila(() => pedir("caja_abrir", { p_ayer: ayer }));
  recibir(r.estado);
  avisarCambio();
  return r.resultado;
}

/**
 * Cierra la caja. `siHay` decide qué hacer si el día ya tenía una ganancia
 * cargada a mano: "caja" | "mano"; sin él, responde "ya_cargada" para preguntar.
 */
export async function cerrarCaja({ id, total, siHay = null }) {
  if (!(await subirPendientes())) return { resultado: "sin_subir" };
  const r = await enFila(() => pedir("caja_cerrar", { p_caja_id: id, p_total: total, p_si_hay: siHay }));
  recibir(r.estado);
  avisarCambio();
  return r;
}

// Al volver internet se sube solo, sin importar en qué sección esté.
window.addEventListener("online", subirPendientes);
setInterval(() => { if (navigator.onLine) subirPendientes(); }, 30000);
