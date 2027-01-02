// Consulta de precios del Inicio en la PC: se pasa la pistola, o se escribe
// el nombre, y el precio aparece abajo sin salir de ahí.

import { icono } from "../nucleo/iconos.js";
import { alPasarPistola, usaPistola } from "../nucleo/pistola.js";
import { hayCapa } from "../nucleo/capa.js";
import { filtrarPorTexto, buscarEnListaPorCodigo } from "../services/productos.service.js";
import { descripcion } from "./producto.js";
import { formatearMoneda } from "../utils/format.js";
import { limpiarCodigo, pareceCodigo } from "../utils/codigos.js";
import { escaparHTML } from "../utils/html.js";

const MAXIMO = 6;

export const htmlConsulta = () => `
  <h2>Consultar un precio</h2>
  <div class="consulta-fila">
    <label class="buscador">${icono("buscar")}
      <input type="search" id="consulta" autocomplete="off" aria-label="Nombre o código del producto" aria-controls="consultaLista" placeholder="Nombre o código del producto" /></label>
    ${usaPistola() ? "" : `<a href="precios.html" data-seccion="precios" data-accion="escanear" class="btn btn-oscuro">${icono("escanear")} Usar la cámara</a>`}
    <div class="consulta-lista" id="consultaLista" aria-live="polite" hidden></div>
  </div>
  <p>${usaPistola() ? "Pasá la pistola por el código o escribí el nombre." : "Escribí el nombre o el código."}</p>`;

/** @returns {(productos) => void} para avisarle cuando llegan los productos. */
export function activarConsulta($, senal) {
  const campo = $("consulta");
  const caja = $("consultaLista");
  let productos = null;

  function buscar() {
    const texto = campo.value.trim();
    caja.hidden = !texto;
    if (!texto) return;
    if (!productos) {
      caja.innerHTML = `<p class="vacio">Trayendo los productos...</p>`;
      return;
    }
    const porCodigo = pareceCodigo(texto) ? buscarEnListaPorCodigo(productos, limpiarCodigo(texto)) : [];
    const items = porCodigo.length ? porCodigo : filtrarPorTexto(productos, texto);
    if (!items.length) {
      const codigo = pareceCodigo(texto) ? limpiarCodigo(texto) : "";
      caja.innerHTML = `<p class="vacio">No encontré ese producto.
        ${codigo ? `<a href="precios.html" data-seccion="precios" data-accion="codigo:${escaparHTML(codigo)}" class="ver-mas">Cargarlo ${icono("flecha")}</a>` : ""}</p>`;
      return;
    }
    const resto = items.length - MAXIMO;
    caja.innerHTML = `<ul>${items.slice(0, MAXIMO).map((p) => `
      <li>
        <div class="fila-texto"><strong>${escaparHTML(p.nombre)}</strong><span>${escaparHTML(descripcion(p) || p.rubro || "")}</span></div>
        <strong class="cifra">${formatearMoneda(p.precio)}</strong>
      </li>`).join("")}</ul>
      ${resto > 0 ? `<p class="ayuda">Hay ${resto} más. Escribí un poco más para achicar la lista.</p>` : ""}`;
  }

  campo.addEventListener("input", buscar);
  campo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      buscar();
      campo.select(); // el próximo código pisa al anterior
    }
    if (e.key === "Escape") {
      campo.value = "";
      buscar();
    }
  });
  campo.focus();
  alPasarPistola((codigo) => {
    if (hayCapa()) return false;
    campo.value = codigo;
    buscar();
    campo.focus();
    campo.select();
  }, senal);

  return (lista) => {
    productos = lista;
    buscar();
  };
}
