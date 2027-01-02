// Cartel con el precio que aparece encima de cualquier sección al pasar la
// pistola. No saca el cursor de donde estaba ni toca lo que se está escribiendo.

import { icono } from "../nucleo/iconos.js";
import { copiaDe } from "../nucleo/datos.js";
import { hayCapa } from "../nucleo/capa.js";
import { textoError } from "../nucleo/avisos.js";
import { listarProductos, buscarEnListaPorCodigo } from "../services/productos.service.js";
import { fichaPrecio } from "./producto.js";
import { escaparHTML } from "../utils/html.js";

const DURA_MS = 12000;
let caja = null;
let reloj = null;
let turno = 0; // si se pasan dos productos seguidos, vale el último

export function cerrarCartel() {
  clearTimeout(reloj);
  caja?.remove();
  caja = null;
}

function mostrar(contenido) {
  cerrarCartel();
  caja = document.createElement("div");
  caja.className = "cartel";
  caja.setAttribute("role", "status");
  caja.innerHTML = `${contenido}<button type="button" class="modal-cerrar" aria-label="Cerrar">${icono("cerrar")}</button>`;
  caja.querySelector(".modal-cerrar").addEventListener("click", cerrarCartel);
  document.body.appendChild(caja);
  reloj = setTimeout(cerrarCartel, DURA_MS);
}

export async function mostrarCartel(codigo) {
  // Lo guardado sale al instante; si el precio cambió desde otro equipo, se corrige.
  const mio = ++turno;
  const html = (lista) => buscarEnListaPorCodigo(lista, codigo).map(fichaPrecio).join("");
  const rapido = html(copiaDe("productos") || []);
  if (rapido) mostrar(rapido);
  try {
    const nuevo = html(await listarProductos());
    if (mio !== turno || (rapido && (!caja || nuevo === rapido))) return;
    mostrar(nuevo || `
      <div class="tarjeta ficha-falta">
        <h2>Este producto todavía no está cargado</h2>
        <p>Código ${escaparHTML(codigo)}</p>
        ${hayCapa() ? "" : `<a href="precios.html" data-seccion="precios" data-accion="codigo:${escaparHTML(codigo)}" class="btn btn-oscuro">${icono("mas")} Cargarlo</a>`}
      </div>`);
  } catch (error) {
    if (mio === turno && !rapido) mostrar(`<div class="tarjeta ficha-falta"><h2>No pude buscar el precio</h2><p>${escaparHTML(textoError(error))}</p></div>`);
  }
}
