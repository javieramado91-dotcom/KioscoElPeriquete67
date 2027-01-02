// =============================================================
//  PISTOLA LECTORA (PC)
// -------------------------------------------------------------
//  Una pistola USB "escribe" el código como si fuera un teclado,
//  muchísimo más rápido que una persona, y suele terminar con
//  Enter o Tab (algunas, con nada). Acá se reconoce esa ráfaga
//  en cualquier parte del sistema, sin hacer clic antes:
//   - Si había un campo enfocado, se lo deja como estaba.
//   - El Enter o Tab del final no guarda ni aprieta nada.
//
//    alPasarPistola((codigo) => { ... }, senal);
//
//  Atiende el último que se anotó. Si devuelve false, pasa al
//  anterior; el primero de todos es el de js/app.js.
// =============================================================

import { limpiarCodigo } from "../utils/codigos.js";

const ENTRE_TECLAS_MS = 80; // una persona no sostiene esta velocidad
const ESPERA_FINAL_MS = 160; // sin Enter ni Tab: se da por terminado
const COLA_MS = 250; // algunas mandan Enter dos veces
// Ocho caracteres o más (EAN-8 es el más corto) y algún número. Con "+" o ","
// es un importe ("1200+850"), no un código.
const PARECE_LEIDO = /^(?=.*\d)[^+,]{8,}$/;

const conMouse = window.matchMedia("(hover: hover) and (pointer: fine)");

/** En la PC se lee con pistola; en el celular, con la cámara. */
export const usaPistola = () => conMouse.matches;

const atienden = [];

/** @returns {() => void} para dejar de atender (también al cortarse `senal`). */
export function alPasarPistola(atender, senal) {
  atienden.push(atender);
  const soltar = () => {
    const i = atienden.indexOf(atender);
    if (i >= 0) atienden.splice(i, 1);
  };
  senal?.addEventListener("abort", soltar, { once: true });
  return soltar;
}

let texto = "";
let ultima = 0;
let campo = null; // cómo estaba el campo enfocado antes de la ráfaga
let reloj = null;
let leidoEn = -Infinity;

function recordarCampo() {
  const el = document.activeElement;
  if (!el?.matches?.("input, textarea, select")) return null;
  let cursor = null;
  try { cursor = [el.selectionStart, el.selectionEnd]; } catch { /* fecha, número */ }
  return { el, valor: el.value, cursor };
}

function devolverCampo() {
  if (!campo?.el.isConnected || campo.el.value === campo.valor) return;
  campo.el.value = campo.valor;
  try { if (campo.cursor) campo.el.setSelectionRange(...campo.cursor); } catch { /* fecha, número */ }
  campo.el.dispatchEvent(new Event(campo.el.matches("select") ? "change" : "input", { bubbles: true }));
}

function terminar() {
  const codigo = limpiarCodigo(texto);
  clearTimeout(reloj);
  texto = "";
  leidoEn = performance.now();
  devolverCampo();
  for (const atender of [...atienden].reverse()) {
    if (atender(codigo) !== false) return;
  }
}

function alTeclear(e) {
  if (!usaPistola() || ["Shift", "CapsLock", "NumLock"].includes(e.key)) return;

  if (e.key === "Enter" || e.key === "Tab") {
    const termina = PARECE_LEIDO.test(texto) && e.timeStamp - ultima <= ESPERA_FINAL_MS;
    if (termina || e.timeStamp - leidoEn < COLA_MS) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    if (termina) terminar();
    texto = "";
    return;
  }

  if (e.key?.length !== 1 || e.repeat || e.ctrlKey || e.altKey || e.metaKey) {
    texto = "";
    return;
  }
  if (!texto || e.timeStamp - ultima > ENTRE_TECLAS_MS) {
    texto = "";
    campo = recordarCampo();
  }
  texto += e.key;
  ultima = e.timeStamp;
  clearTimeout(reloj);
  reloj = setTimeout(() => {
    if (/^\d{8,14}$/.test(texto)) terminar();
    texto = "";
  }, ESPERA_FINAL_MS);
}

// En captura: llega antes que los formularios y los botones.
document.addEventListener("keydown", alTeclear, true);
