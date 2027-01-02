// Pide un código de barras: en la PC, con la pistola; en el celular, con la cámara.
//   const codigo = await leerCodigo({ titulo, aviso });  // string o null

import { escanearCodigo } from "./scanner.js";
import { alVolver, hayCapa } from "../nucleo/capa.js";
import { icono } from "../nucleo/iconos.js";
import { alPasarPistola, usaPistola } from "../nucleo/pistola.js";
import { limpiarCodigo } from "../utils/codigos.js";

export function leerCodigo(opciones = {}) {
  return usaPistola() ? esperarPistola(opciones) : escanearCodigo(opciones);
}

function esperarPistola({ titulo = "Pasá la pistola por el código", aviso = "" }) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay abierto";
    overlay.innerHTML = `
      <div class="modal-card con-pistola" role="dialog" aria-modal="true" aria-label="Leer un código de barras">
        <div class="modal-header">
          <h2 class="modal-titulo"></h2>
          <button type="button" class="modal-cerrar" data-accion="cerrar" aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        <p class="carga-estado ok" role="status"></p>
        <div class="pistola-espera">${icono("escanear")}<p>Esperando el código de la pistola...</p></div>
        <form class="codigo-row" novalidate>
          <input type="text" inputmode="numeric" autocomplete="off" aria-label="Código de barras" placeholder="O escribí el código" />
          <button type="submit" class="btn btn-oscuro">Usar este</button>
        </form>
        <button type="button" class="ver-mas" data-accion="camara">${icono("camara")} Usar la cámara</button>
      </div>`;
    overlay.querySelector(".modal-titulo").textContent = titulo;
    overlay.querySelector(".carga-estado").textContent = aviso;
    document.body.appendChild(overlay);
    document.body.classList.add("con-capa");
    const campo = overlay.querySelector("input");

    function cerrar(codigo) {
      soltarPistola();
      soltarCapa();
      overlay.remove();
      if (!hayCapa()) document.body.classList.remove("con-capa");
      resolve(codigo);
    }
    const soltarPistola = alPasarPistola((codigo) => cerrar(codigo));
    const soltarCapa = alVolver(() => cerrar(null));

    overlay.querySelector('[data-accion="cerrar"]').addEventListener("click", () => cerrar(null));
    overlay.querySelector('[data-accion="camara"]').addEventListener("click", () => cerrar(escanearCodigo({ aviso })));
    overlay.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const codigo = limpiarCodigo(campo.value);
      if (codigo) cerrar(codigo);
      else campo.focus();
    });
    campo.focus();
  });
}
