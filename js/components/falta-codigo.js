// Un código que no está cargado, en medio de una venta. Con el precio alcanza
// para seguir cobrando; si además tiene nombre, queda cargado para la próxima.

import { icono } from "../nucleo/iconos.js";
import { alVolver, hayCapa } from "../nucleo/capa.js";
import { avisar, textoError } from "../nucleo/avisos.js";
import { alPasarPistola, usaPistola } from "../nucleo/pistola.js";
import { agregarProducto } from "../services/productos.service.js";
import { buscarPorCodigoBarras } from "../services/catalogo.service.js";
import { opcionesRubro } from "./producto.js";
import { leerImporte } from "../utils/caja.js";
import { renglonDe, renglonSuelto } from "../utils/venta.js";
import { escaparHTML } from "../utils/html.js";

/**
 * @param buscar     mira si otro equipo ya lo cargó; si aparece, se usa ese.
 * @param alGuardar  (producto, renglon) cuando terminó de cargarse, después de vender.
 * @returns {Promise<object|null>} el renglón para la venta
 */
export function cargarEnVenta({ codigo, uid, buscar, alGuardar }) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay abierto";
    overlay.innerHTML = `
      <form class="modal-card falta-codigo" role="dialog" aria-modal="true" aria-labelledby="fcTitulo" novalidate>
        <div class="modal-header"><div><h2 class="modal-titulo" id="fcTitulo">Este no está cargado</h2>
          <p class="suave">Código ${escaparHTML(codigo)}</p></div>
          <button type="button" class="modal-cerrar" data-accion="cerrar" aria-label="No venderlo">${icono("cerrar")}</button></div>
        <div class="campo"><label for="fcPrecio">¿Cuánto sale?</label>
          <div class="money-input grande"><span class="money-symbol">$</span>
            <input type="text" id="fcPrecio" inputmode="decimal" autocomplete="off" placeholder="0" /></div></div>
        <div class="dos">
          <div class="campo"><label for="fcNombre">Nombre <span class="opcional">(opcional)</span></label>
            <input type="text" id="fcNombre" maxlength="100" autocomplete="off" /></div>
          <div class="campo"><label for="fcRubro">Rubro</label><select id="fcRubro">${opcionesRubro()}</select></div>
        </div>
        <p class="ayuda" id="fcAyuda">Con nombre, queda cargado para la próxima.</p>
        <div class="message message-error" role="alert"></div>
        <button type="submit" class="btn btn-grande btn-anotar">Agregar a la venta</button>
      </form>`;
    document.body.appendChild(overlay);
    document.body.classList.add("con-capa");
    const $ = (id) => overlay.querySelector(`#${id}`);
    const msg = overlay.querySelector(".message");
    let extra = { marca: "", detalle: "" };
    let cerrado = false;
    $("fcRubro").value = "Otros";

    function cerrar(resultado) {
      if (cerrado) return;
      cerrado = true;
      soltarPistola();
      soltar();
      overlay.remove();
      if (!hayCapa()) document.body.classList.remove("con-capa");
      resolve(resultado);
    }
    const soltar = alVolver(() => cerrar(null));
    const soltarPistola = alPasarPistola(() => avisar("Primero poné el precio de este y después pasá el otro.", "error"));
    overlay.querySelector('[data-accion="cerrar"]').addEventListener("click", () => cerrar(null));

    overlay.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const { monto, error } = leerImporte($("fcPrecio").value);
      if (!monto) {
        msg.textContent = error || "Poné el precio para seguir.";
        return $("fcPrecio").focus();
      }
      const nombre = $("fcNombre").value.trim();
      if (!nombre) return cerrar(renglonSuelto(monto));
      const renglon = renglonDe({ id: null, nombre, precio: monto }, 1);
      cerrar(renglon); // la venta sigue; el producto se guarda por atrás
      agregarProducto({ nombre, ...extra, precio: monto, cantidad: 0, codigo_barras: codigo, rubro: $("fcRubro").value, uid })
        .then((producto) => alGuardar(producto, renglon))
        .catch((err) => avisar(`Se vendió igual, pero ${nombre} no quedó cargado. ${textoError(err)}`, "error"));
    });

    if (usaPistola() || matchMedia("(pointer: coarse)").matches) $("fcPrecio").focus();
    buscar().then((producto) => {
      if (producto && !producto.por_peso) cerrar(renglonDe(producto, 1));
    }).catch(() => {});
    buscarPorCodigoBarras(codigo).then((r) => {
      if (!r || cerrado || $("fcNombre").value.trim()) return;
      extra = { marca: r.marca, detalle: r.detalle };
      $("fcNombre").value = r.nombre;
      if (r.rubro) $("fcRubro").value = r.rubro;
      $("fcAyuda").textContent = "Lo encontré en el catálogo gratuito. Con el precio queda cargado para la próxima.";
    }).catch(() => {});
  });
}
