// =============================================================
//  PRECIOS DE LO QUE NO TIENE CÓDIGO
// -------------------------------------------------------------
//  Pan, fiambre, verdura, golosinas sueltas: una lista con el
//  precio a mano. Se toca, se escribe y con Enter se guarda y
//  pasa al de abajo. Más abajo, nombres comunes sin precio: al
//  ponérselo quedan cargados y aparecen como botón en Ventas.
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { avisar, preguntar, textoError } from "../nucleo/avisos.js";
import { crearModal } from "../nucleo/capa.js";
import { actualizarProducto, agregarProducto, eliminarProducto, filtrarPorTexto, sinCodigo } from "../services/productos.service.js";
import { opcionesRubro } from "./producto.js";
import { leerImporte } from "../utils/caja.js";
import { COMUNES } from "../utils/comunes.js";
import { normalizar } from "../utils/cuentas.js";
import { montoEditable } from "../utils/format.js";
import { RUBROS } from "../utils/rubros.js";
import { escaparHTML } from "../utils/html.js";

const unidad = (porPeso) => (porPeso ? "el kilo" : "cada uno");
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, "es");

/**
 * @param alCambiar  (productos) después de guardar: la lista nueva.
 * @returns {{ pintar(productos, texto, rubro), nuevo() }}
 */
export function preciosSinCodigo({ caja, uid, admin, alCambiar }) {
  caja.innerHTML = `
    <div id="scLista"></div>
    <button type="button" class="btn btn-oscuro btn-grande" id="scNuevo">${icono("mas")} Agregar otro</button>
    <div class="modal-overlay" id="scModal">
      <form class="modal-card" role="dialog" aria-modal="true" aria-labelledby="scTitulo" novalidate>
        <div class="modal-header"><h2 class="modal-titulo" id="scTitulo"></h2>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button></div>
        <div class="campo"><label for="scNombre">Nombre</label>
          <input type="text" id="scNombre" maxlength="100" autocomplete="off" placeholder="Ej: Queso de campo" /></div>
        <div class="chips" role="group" aria-label="Cómo se vende">
          <button type="button" class="chip" data-peso="si">Por peso</button>
          <button type="button" class="chip" data-peso="no">Por unidad</button></div>
        <div class="dos">
          <div class="campo"><label for="scPrecio" id="scPrecioRotulo"></label>
            <div class="money-input"><span class="money-symbol">$</span>
              <input type="text" id="scPrecio" inputmode="decimal" autocomplete="off" placeholder="0" /></div></div>
          <div class="campo"><label for="scRubro">Rubro</label><select id="scRubro">${opcionesRubro()}</select></div>
        </div>
        <div class="message message-error" role="alert" id="scMsg"></div>
        <div class="modal-acciones">
          <button type="submit" class="btn btn-principal btn-grande">Guardar</button>
          ${admin ? `<button type="button" class="btn btn-suave btn-borrar" id="scEliminar">${icono("borrar")} Eliminar</button>` : ""}
        </div>
      </form>
    </div>`;
  const $ = (id) => caja.querySelector(`#${id}`);
  const lista = $("scLista");
  let productos = [];
  let filtro = ["", "todos"];
  let pendiente = false; // llegó algo nuevo mientras se escribía un precio

  const fila = (p, atributo) => `
    <li class="fila precio-fila" ${atributo}>
      ${p.id ? `<button type="button" class="fila-texto" data-editar="${escaparHTML(p.id)}"><strong>${escaparHTML(p.nombre)}</strong></button>`
    : `<span class="fila-texto"><strong>${escaparHTML(p.nombre)}</strong></span>`}
      ${p.id ? `<span class="precio-unidad">${unidad(p.por_peso)}</span>`
    : `<button type="button" class="precio-unidad" data-unidad aria-label="${unidad(p.por_peso)}. Cambiar">${unidad(p.por_peso)}</button>`}
      <label class="money-input"><span class="money-symbol">$</span>
        <input type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" aria-label="Precio de ${escaparHTML(p.nombre)}" placeholder="—" value="${escaparHTML(montoEditable(p.precio))}" /></label>
    </li>`;
  const grupos = (items, hacerFila) => RUBROS.map((rubro) => {
    const suyos = items.filter((p) => (RUBROS.includes(p.rubro) ? p.rubro : "Otros") === rubro).sort(porNombre);
    return suyos.length ? `<section><h3>${rubro}</h3><ul class="lista">${suyos.map(hacerFila).join("")}</ul></section>` : "";
  }).join("");

  const comunes = COMUNES.map((c, i) => ({ ...c, i }));
  function dibujar() {
    pendiente = false;
    const [texto, rubro] = filtro;
    const filtrar = (items) => filtrarPorTexto(items, texto).filter((p) => rubro === "todos" || p.rubro === rubro);
    const todos = sinCodigo(productos);
    const nombres = new Set(todos.map((p) => normalizar(p.nombre)));
    const cargados = filtrar(todos);
    const sugeridos = filtrar(comunes.filter((c) => !nombres.has(normalizar(c.nombre))));
    lista.innerHTML = `
      ${cargados.length ? `<div class="precio-grupos">${grupos(cargados, (p) => fila(p, `data-id="${escaparHTML(p.id)}"`))}</div>` : ""}
      ${sugeridos.length ? `<h2 class="subtitulo">${todos.length ? "¿Vendés algo de esto?" : "Poné el precio de lo que vendés"}</h2>
        <p class="ayuda">Poneles precio solo a los que vendés. Tocá “el kilo” o “cada uno” para cambiar cómo se vende.</p>
        <div class="precio-grupos">${grupos(sugeridos, (c) => fila(c, `data-comun="${c.i}"`))}</div>` : ""}
      ${!cargados.length && !sugeridos.length ? '<p class="vacio">No hay ninguno con ese nombre. Agregalo con el botón de abajo.</p>' : ""}`;
  }
  const escribiendo = () => lista.contains(document.activeElement) && document.activeElement.matches("input");
  const pintar = (nuevos, texto = filtro[0], rubro = filtro[1]) => {
    const mismoFiltro = filtro[0] === texto && filtro[1] === rubro;
    productos = nuevos;
    filtro = [texto, rubro];
    if (mismoFiltro && escribiendo()) pendiente = true;
    else dibujar();
  };
  lista.addEventListener("focusout", () => setTimeout(() => { if (pendiente && !escribiendo()) dibujar(); }, 200));

  const reemplazar = (p) => {
    productos = productos.some((x) => x.id === p.id) ? productos.map((x) => (x.id === p.id ? p : x)) : [...productos, p];
    alCambiar(productos);
  };

  // ---------- Precio en la lista ----------
  lista.addEventListener("focusin", (e) => { if (e.target.matches("input")) e.target.select(); });
  lista.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.matches("input")) return;
    e.preventDefault();
    const campos = [...lista.querySelectorAll("input")];
    const siguiente = campos[campos.indexOf(e.target) + 1];
    if (siguiente) siguiente.focus(); // al salir del campo se guarda
    else e.target.blur();
  });
  lista.addEventListener("change", async (e) => {
    const campo = e.target;
    const li = campo.closest("li");
    const producto = li.dataset.id && productos.find((p) => p.id === li.dataset.id);
    const volver = () => { campo.value = producto ? montoEditable(producto.precio) : ""; };
    const { monto, error } = leerImporte(campo.value);
    if (!monto) {
      if (error) avisar(error, "error");
      return volver();
    }
    if (producto?.precio === monto) return volver();
    li.dataset.estado = "guardando";
    try {
      if (producto) {
        await actualizarProducto(producto.id, { precio: monto });
        reemplazar({ ...producto, precio: monto });
      } else {
        const comun = comunes[li.dataset.comun];
        const nuevo = await agregarProducto({ ...comun, precio: monto, uid });
        // La fila queda en su lugar: si se reordenara, se perdería el hilo al cargar varios.
        li.removeAttribute("data-comun");
        li.dataset.id = nuevo.id;
        reemplazar(nuevo);
      }
      campo.value = montoEditable(monto);
      li.dataset.estado = "guardado";
    } catch (err) {
      delete li.dataset.estado;
      volver();
      avisar(textoError(err), "error");
    }
  });

  // ---------- Nombre, rubro y cómo se vende ----------
  const modal = crearModal($("scModal"));
  let editando = null;
  let porPeso = true;
  function elegirPeso(si) {
    porPeso = si;
    for (const b of caja.querySelectorAll("[data-peso]")) b.setAttribute("aria-pressed", (b.dataset.peso === "si") === si);
    $("scPrecioRotulo").textContent = si ? "Precio del kilo" : "Precio de cada uno";
  }
  function abrir(producto) {
    editando = producto;
    $("scTitulo").textContent = producto ? producto.nombre : "Agregar sin código";
    $("scNombre").value = producto?.nombre ?? filtro[0];
    $("scPrecio").value = montoEditable(producto?.precio);
    $("scRubro").value = producto?.rubro ?? (filtro[1] === "todos" ? "Otros" : filtro[1]);
    $("scMsg").textContent = "";
    if (admin) $("scEliminar").hidden = !producto;
    elegirPeso(producto ? Boolean(producto.por_peso) : true);
    modal.abrir();
    if (!producto) $("scNombre").focus();
  }
  lista.addEventListener("click", (e) => {
    const boton = e.target.closest("button");
    if (!boton) return;
    if (boton.dataset.editar) return abrir(productos.find((p) => p.id === boton.dataset.editar));
    const comun = comunes[boton.closest("li").dataset.comun];
    if (!comun) return; // ya quedó cargado
    comun.por_peso = !comun.por_peso;
    boton.textContent = unidad(comun.por_peso);
    boton.setAttribute("aria-label", `${unidad(comun.por_peso)}. Cambiar`);
  });
  $("scNuevo").addEventListener("click", () => abrir(null));
  caja.querySelector(".chips").addEventListener("click", (e) => { if (e.target.dataset.peso) elegirPeso(e.target.dataset.peso === "si"); });
  caja.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nombre = $("scNombre").value.trim();
    const { monto, error } = leerImporte($("scPrecio").value);
    if (!nombre) { $("scMsg").textContent = "Escribí el nombre."; return $("scNombre").focus(); }
    if (!monto) { $("scMsg").textContent = error || "Poné el precio."; return $("scPrecio").focus(); }
    const datos = { nombre, rubro: $("scRubro").value, precio: monto, por_peso: porPeso };
    e.submitter.disabled = true;
    try {
      if (editando) {
        await actualizarProducto(editando.id, datos);
        reemplazar({ ...editando, ...datos });
      } else reemplazar(await agregarProducto({ ...datos, uid }));
      modal.cerrar();
      dibujar();
      avisar(`Guardado: ${nombre}`);
    } catch (err) {
      $("scMsg").textContent = textoError(err);
    }
    e.submitter.disabled = false;
  });
  $("scEliminar")?.addEventListener("click", async () => {
    const { id, nombre } = editando;
    if (!(await preguntar(`¿Eliminar "${nombre}"?`, { aceptar: "Eliminar", peligro: true }))) return;
    try {
      await eliminarProducto(id);
      productos = productos.filter((p) => p.id !== id);
      alCambiar(productos);
      modal.cerrar();
      dibujar();
    } catch (err) {
      avisar(textoError(err), "error");
    }
  });

  return { pintar };
}
