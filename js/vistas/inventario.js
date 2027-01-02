// =============================================================
//  STOCK (inventario)
// -------------------------------------------------------------
//  El alta de producto es un ASISTENTE paso a paso (wizard):
//   1. Código de barras o QR (escanear / escribir, opcional).
//   2. Nombre del producto.
//   3. Marca (opcional).
//   4. Detalle (opcional).
//   5. Rubro (lista de botones para tocar).
//   6. Precio.
//   7. Cantidad en stock.
//   8. ¿Tiene vencimiento? → fecha → Guardar.
//
//  Además, "Cargar escaneando" (components/alta-rapida.js) carga
//  varios productos seguidos en una sola pantalla.
//
//  Guarda TODA la info de cada producto para el control de stock
//  y un futuro módulo de ventas (que descontará la cantidad).
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { crearModal, hayCapa } from "../nucleo/capa.js";
import { avisar, preguntar, textoError } from "../nucleo/avisos.js";
import {
  listarProductos,
  agregarProducto,
  actualizarProducto,
  buscarEnListaPorCodigo,
  eliminarProducto,
  filtrarPorTexto,
  filtrarPorRubro,
} from "../services/productos.service.js";
import { buscarPorCodigoBarras } from "../services/catalogo.service.js";
import { leerCodigo } from "../components/lector.js";
import { alPasarPistola } from "../nucleo/pistola.js";
import { cargarEscaneando } from "../components/alta-rapida.js";
import { contenidoProducto, controlaVencimiento, opcionesRubro } from "../components/producto.js";
import { formatearMoneda, montoEditable, parsearMonto } from "../utils/format.js";
import { RUBROS } from "../utils/rubros.js";
import { escaparHTML } from "../utils/html.js";

// Pasos del asistente (en orden).
const PASOS = [
  { key: "codigo", tipo: "codigo", titulo: "Código de barras o QR", sub: "Escaneá o escribí el código. Si el producto no tiene, tocá Siguiente." },
  { key: "nombre", tipo: "texto", titulo: "¿Qué producto es?", sub: "Escribí el nombre del producto.", placeholder: "Ej: Gaseosa Coca-Cola" },
  { key: "marca", tipo: "texto", titulo: "Marca", sub: "Opcional. Si no sabés, tocá Siguiente.", placeholder: "Ej: Coca-Cola" },
  { key: "detalle", tipo: "texto", titulo: "Detalle", sub: "Opcional: tamaño, peso o variedad.", placeholder: "Ej: 1.5 L" },
  { key: "rubro", tipo: "rubro", titulo: "Elegí el rubro", sub: "Tocá la categoría que corresponde." },
  { key: "precio", tipo: "precio", titulo: "Precio", sub: "¿A cuánto lo vendés?", placeholder: "0" },
  { key: "cantidad", tipo: "cantidad", titulo: "Cantidad en stock", sub: "¿Cuántas unidades tenés?", placeholder: "0" },
  { key: "vencimiento", tipo: "vencimiento", titulo: "¿Tiene fecha de vencimiento?", sub: "Si la tiene, la cargamos para avisarte antes de que se venza." },
];
const TOTAL = PASOS.length;

export function montar({ raiz, $, user, admin, datos, senal }) {
  raiz.innerHTML = `
    <div class="acciones">
      <button type="button" class="btn btn-principal btn-grande" id="btnEscaneando">${icono("escanear")} Cargar escaneando</button>
      <button type="button" class="btn btn-suave" id="btnAbrirAlta">${icono("pasos")} Cargar paso a paso</button>
    </div>
    <div class="filtros">
      <label class="buscador">${icono("buscar")}
        <input type="search" id="buscador" autocomplete="off" aria-label="Buscar producto" placeholder="Buscar producto" /></label>
      <select id="filtroRubro" aria-label="Rubro"><option value="todos">Todos los rubros</option>${opcionesRubro()}</select>
    </div>
    <h2 class="subtitulo">Productos <span class="cuenta" id="contadorProd">0</span></h2>
    <ul class="lista" id="listaProductos"><li class="fila-espera"></li></ul>
    <p id="listaVacia" class="vacio" hidden></p>

    <!-- Asistente de alta, paso a paso -->
    <div class="modal-overlay" id="modalAlta">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="wizTitulo">
        <div class="wizard-top">
          <div class="wizard-progress"><div class="wizard-bar" id="wizBar"></div></div>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        <div class="wizard-paso" id="wizPasoInfo"></div>
        <h2 class="modal-titulo" id="wizTitulo"></h2>
        <p class="wizard-sub" id="wizSub"></p>
        <div class="wizard-body" id="wizBody"></div>
        <div id="wizMsg" class="message" role="alert"></div>
        <div class="wizard-footer">
          <button type="button" class="btn btn-suave" id="wizAtras">Atrás</button>
          <button type="button" class="btn btn-principal btn-grande" id="wizSiguiente">Siguiente</button>
        </div>
      </div>
    </div>

    <!-- Editar un producto -->
    <div class="modal-overlay" id="modalEditar">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="editTitulo">
        <div class="modal-header">
          <h2 class="modal-titulo" id="editTitulo">Editar producto</h2>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        <form id="formEditar" novalidate>
          <div class="campo">
            <label for="editPrecio">Precio de venta</label>
            <div class="money-input"><span class="money-symbol">$</span>
              <input type="text" id="editPrecio" inputmode="decimal" autocomplete="off" /></div>
          </div>
          <div class="campo">
            <label for="editNombre">Producto</label>
            <input type="text" id="editNombre" maxlength="100" />
          </div>
          <div class="dos">
            <div class="campo"><label for="editMarca">Marca</label><input type="text" id="editMarca" maxlength="80" /></div>
            <div class="campo"><label for="editDetalle">Tamaño</label><input type="text" id="editDetalle" maxlength="100" /></div>
          </div>
          <div class="dos">
            <div class="campo"><label for="editRubro">Rubro</label><select id="editRubro">${opcionesRubro()}</select></div>
            <div class="campo"><label for="editCantidad">Cantidad</label><input type="number" id="editCantidad" inputmode="numeric" min="0" step="1" /></div>
          </div>
          <div class="campo">
            <label for="editCodigo">Código de barras</label>
            <div class="codigo-row">
              <input type="text" id="editCodigo" inputmode="numeric" placeholder="Sin código" />
              <button type="button" class="btn btn-suave" id="btnEditarEscanear" aria-label="Escanear el código">${icono("escanear")}</button>
            </div>
          </div>
          <div class="campo">
            <label class="casilla"><input type="checkbox" id="editTieneVenc" /><span>Tiene fecha de vencimiento</span></label>
            <div id="editBloqueVenc" hidden><input type="date" id="editFechaVenc" aria-label="Fecha de vencimiento" /></div>
          </div>
          <div id="editMsg" class="message" role="alert"></div>
          <div class="modal-acciones">
            <button type="submit" class="btn btn-principal btn-grande" id="btnEditarGuardar">Guardar cambios</button>
            ${admin ? `<button type="button" class="btn btn-borrar" id="btnEliminar">${icono("borrar")} Eliminar producto</button>` : ""}
          </div>
        </form>
      </div>
    </div>`;

  // --- Referencias generales ---
  const buscador = $("buscador");
  const filtroRubro = $("filtroRubro");
  const lista = $("listaProductos");
  const listaVacia = $("listaVacia");
  const contador = $("contadorProd");

  // --- Referencias del asistente ---
  const modalAlta = crearModal($("modalAlta"));
  const btnAbrirAlta = $("btnAbrirAlta");
  const wizBar = $("wizBar");
  const wizPasoInfo = $("wizPasoInfo");
  const wizTitulo = $("wizTitulo");
  const wizSub = $("wizSub");
  const wizBody = $("wizBody");
  const wizMsg = $("wizMsg");
  const wizAtras = $("wizAtras");
  const wizSiguiente = $("wizSiguiente");

  // --- Referencias de edición ---
  const modalEditar = crearModal($("modalEditar"), { alCerrar: () => { editandoId = null; } });
  const editCodigo = $("editCodigo");
  const editNombre = $("editNombre");
  const editMarca = $("editMarca");
  const editDetalle = $("editDetalle");
  const editRubro = $("editRubro");
  const editPrecio = $("editPrecio");
  const editCantidad = $("editCantidad");
  const editTieneVenc = $("editTieneVenc");
  const editBloqueVenc = $("editBloqueVenc");
  const editFechaVenc = $("editFechaVenc");
  const editMsg = $("editMsg");
  const formEditar = $("formEditar");
  const btnEditarEscanear = $("btnEditarEscanear");
  const btnEditarGuardar = $("btnEditarGuardar");

  let productos = [];
  let editandoId = null;
  let editSucio = false; // ¿cambió algo desde que se abrió?

  // =====================================================
  //  ASISTENTE DE ALTA (wizard)
  // =====================================================
  let paso = 0;
  let borrador = nuevoBorrador();

  function nuevoBorrador() {
    return {
      codigo: "", nombre: "", marca: "", detalle: "",
      rubro: "", precio: "", cantidad: "",
      tieneVenc: false, fecha: "",
    };
  }

  function abrirWizard() {
    borrador = nuevoBorrador();
    paso = 0;
    modalAlta.abrir();
    pintarPaso();
  }
  btnAbrirAlta.addEventListener("click", abrirWizard);

  // Carga rápida: escanear → precio → guardar → siguiente.
  $("btnEscaneando").addEventListener("click", () => cargarVarios());
  async function cargarVarios(codigo = null) {
    let cuantos = 0;
    await cargarEscaneando({
      productos,
      uid: user.id,
      codigo,
      alGuardar: (p) => {
        cuantos++;
        productos.push(p);
        render();
      },
    });
    if (!cuantos) return;
    avisar(cuantos === 1 ? "Cargaste 1 producto." : `Cargaste ${cuantos} productos.`);
    await cargar();
  }

  // Pistola: si el producto está, se abre para corregirlo; si falta, se carga.
  alPasarPistola((codigo) => {
    const [p] = buscarEnListaPorCodigo(productos, codigo);
    if ($("modalAlta").classList.contains("abierto")) {
      if (PASOS[paso].tipo === "codigo") usarCodigoEnWizard(codigo);
      else avisar("Primero guardá o cerrá este producto.", "error");
    } else if (editandoId) {
      if (p?.id === editandoId) return;
      if (!p && !editCodigo.value.trim()) {
        editCodigo.value = codigo;
        editSucio = true;
        avisar("Código agregado. Falta guardar los cambios.");
      } else if (p && !editSucio) abrirEditar(p);
      else avisar("Primero guardá o cerrá este producto.", "error");
    } else if (hayCapa()) return false;
    else if (p) abrirEditar(p);
    else cargarVarios(codigo);
  }, senal);

  function mostrarWizMsg(texto) {
    wizMsg.textContent = texto || "";
    wizMsg.className = texto ? "message message-error" : "message";
  }

  function pintarPaso() {
    const p = PASOS[paso];
    mostrarWizMsg("");
    wizBar.style.width = `${((paso + 1) / TOTAL) * 100}%`;
    wizPasoInfo.textContent = `Paso ${paso + 1} de ${TOTAL}`;
    wizTitulo.textContent = p.titulo;
    wizSub.textContent = p.sub;
    wizAtras.style.visibility = paso === 0 ? "hidden" : "visible";
    wizSiguiente.textContent = paso === TOTAL - 1 ? "Guardar producto" : "Siguiente";

    if (p.tipo === "codigo") {
      wizBody.innerHTML = `
        <div class="codigo-row">
          <input type="text" id="wizInput" inputmode="numeric" placeholder="Escaneá o escribí el código" value="${escaparHTML(borrador.codigo)}" />
          <button type="button" class="btn btn-principal" id="wizEscanear">${icono("escanear")} Escanear</button>
        </div>`;
      $("wizEscanear").addEventListener("click", escanearEnWizard);
    } else if (p.tipo === "rubro") {
      wizBody.innerHTML = `
        <div class="rubro-grid">
          ${RUBROS.map((r) => `
            <button type="button" class="rubro-opcion ${r === borrador.rubro ? "sel" : ""}" data-rubro="${escaparHTML(r)}">
              ${escaparHTML(r)}
            </button>`).join("")}
        </div>`;
      wizBody.querySelectorAll("[data-rubro]").forEach((b) => {
        b.addEventListener("click", () => {
          borrador.rubro = b.dataset.rubro;
          // Selección + avance automático (más ágil).
          avanzar();
        });
      });
    } else if (p.tipo === "vencimiento") {
      wizBody.innerHTML = `
        <div class="venc-opciones">
          <button type="button" class="venc-opcion ${borrador.tieneVenc ? "sel" : ""}" id="vencSi">Sí, tiene</button>
          <button type="button" class="venc-opcion ${!borrador.tieneVenc ? "sel" : ""}" id="vencNo">No tiene</button>
        </div>
        <div class="campo" id="wizFechaBlock" ${borrador.tieneVenc ? "" : "hidden"} style="margin-top:1rem">
          <label for="wizFecha">Fecha de vencimiento</label>
          <input type="date" id="wizFecha" value="${escaparHTML(borrador.fecha)}" />
        </div>`;
      const vencSi = $("vencSi");
      const vencNo = $("vencNo");
      const fechaBlock = $("wizFechaBlock");
      vencSi.addEventListener("click", () => {
        borrador.tieneVenc = true;
        vencSi.classList.add("sel"); vencNo.classList.remove("sel");
        fechaBlock.hidden = false;
        $("wizFecha").focus();
      });
      vencNo.addEventListener("click", () => {
        borrador.tieneVenc = false;
        borrador.fecha = "";
        vencNo.classList.add("sel"); vencSi.classList.remove("sel");
        fechaBlock.hidden = true;
      });
    } else {
      // texto / precio / cantidad
      const tipoInput = p.tipo === "precio" ? "text" : p.tipo === "cantidad" ? "number" : "text";
      const inputmode = p.tipo === "precio" ? "decimal" : p.tipo === "cantidad" ? "numeric" : "text";
      const min = p.tipo === "cantidad" ? `min="0" step="1"` : "";
      const valor = escaparHTML(borrador[p.key] || "");
      if (p.tipo === "precio") {
        wizBody.innerHTML = `
          <div class="money-input grande">
            <span class="money-symbol">$</span>
            <input type="text" id="wizInput" inputmode="decimal" placeholder="${p.placeholder || ""}" autocomplete="off" value="${valor}" />
          </div>`;
      } else {
        wizBody.innerHTML = `
          <input class="wiz-input-grande" type="${tipoInput}" id="wizInput" inputmode="${inputmode}" ${min}
            maxlength="100" placeholder="${p.placeholder || ""}" value="${valor}" />`;
      }
      const inp = $("wizInput");
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); avanzar(); }
      });
    }

    // Enfocar el primer campo (si hay).
    const primerInput = $("wizInput") || $("wizFecha");
    if (primerInput) setTimeout(() => primerInput.focus(), 50);
  }

  function leerPasoActual() {
    const p = PASOS[paso];
    const inp = $("wizInput");
    if (inp) borrador[p.key] = inp.value;
    if (p.tipo === "vencimiento") {
      const f = $("wizFecha");
      if (f) borrador.fecha = f.value;
    }
  }

  function validarPasoActual() {
    const p = PASOS[paso];
    if (p.key === "nombre" && !borrador.nombre.trim()) return "Escribí el nombre del producto.";
    if (p.key === "rubro" && !borrador.rubro) return "Tocá un rubro para continuar.";
    if (p.key === "precio") {
      const n = parsearMonto(borrador.precio);
      if (borrador.precio === "" || isNaN(n) || n < 0) return "Poné un precio válido.";
    }
    if (p.key === "cantidad") {
      const n = Number(borrador.cantidad);
      if (borrador.cantidad !== "" && (isNaN(n) || n < 0)) return "Poné una cantidad válida.";
    }
    if (p.key === "vencimiento" && borrador.tieneVenc && !borrador.fecha) {
      return "Marcaste que vence: poné la fecha.";
    }
    return null;
  }

  async function avanzar() {
    leerPasoActual();
    const error = validarPasoActual();
    if (error) return mostrarWizMsg(error);
    if (paso === TOTAL - 1) return guardarDesdeWizard();
    paso++;
    pintarPaso();
  }
  function retroceder() {
    leerPasoActual();
    if (paso > 0) { paso--; pintarPaso(); }
  }
  wizSiguiente.addEventListener("click", avanzar);
  wizAtras.addEventListener("click", retroceder);

  async function escanearEnWizard() {
    const codigo = await leerCodigo();
    if (codigo) await usarCodigoEnWizard(codigo);
  }
  async function usarCodigoEnWizard(codigo) {
    borrador.codigo = codigo;
    const inp = $("wizInput");
    if (inp) inp.value = codigo;
    // Si todavía no hay nombre, intentamos completar desde el catálogo gratuito.
    if (!borrador.nombre.trim()) {
      mostrarWizMsg("");
      wizMsg.className = "message message-success";
      wizMsg.textContent = "Buscando en el catálogo...";
      try {
        const r = await buscarPorCodigoBarras(codigo);
        if (r && (r.nombre || r.marca)) {
          borrador.nombre = r.nombre || "";
          borrador.marca = r.marca || "";
          borrador.detalle = r.detalle || "";
          wizMsg.textContent = "¡Encontrado! Ya completé nombre y marca. Tocá Siguiente para revisarlos.";
        } else {
          wizMsg.textContent = "Código guardado. Completá los datos a mano.";
        }
      } catch (_) {
        wizMsg.textContent = "Código guardado. Completá los datos a mano.";
      }
    }
  }

  async function guardarDesdeWizard() {
    const valorPrecio = parsearMonto(borrador.precio);
    const valorCantidad = Math.max(0, Math.round(Number(borrador.cantidad) || 0));
    wizSiguiente.disabled = true;
    wizSiguiente.textContent = "Guardando...";
    try {
      await agregarProducto({
        nombre: borrador.nombre,
        marca: borrador.marca,
        detalle: borrador.detalle,
        precio: valorPrecio,
        cantidad: valorCantidad,
        codigo_barras: borrador.codigo,
        rubro: borrador.rubro,
        tiene_vencimiento: borrador.tieneVenc,
        fecha_vencimiento: borrador.fecha,
        uid: user.id,
      });
      modalAlta.cerrar();
      avisar(`Guardado: ${borrador.nombre.trim()} a ${formatearMoneda(valorPrecio)}.`);
      await cargar();
    } catch (err) {
      mostrarWizMsg(textoError(err));
      console.error("Error guardando producto:", err);
    } finally {
      wizSiguiente.disabled = false;
      wizSiguiente.textContent = "Guardar producto";
    }
  }

  // =====================================================
  //  EDITAR PRODUCTO
  // =====================================================
  function abrirEditar(p) {
    editandoId = p.id;
    editSucio = false;
    editCodigo.value = p.codigo_barras || "";
    editNombre.value = p.nombre || "";
    editMarca.value = p.marca || "";
    editDetalle.value = p.detalle || "";
    editRubro.value = RUBROS.includes(p.rubro) ? p.rubro : "Otros";
    editPrecio.value = montoEditable(p.precio);
    editCantidad.value = p.cantidad != null ? String(p.cantidad) : "0";
    editTieneVenc.checked = controlaVencimiento(p);
    editBloqueVenc.hidden = !editTieneVenc.checked;
    editFechaVenc.value = p.fecha_vencimiento || "";
    editMsg.textContent = "";
    editMsg.className = "message";
    modalEditar.abrir();
  }
  formEditar.addEventListener("input", () => { editSucio = true; });
  editTieneVenc.addEventListener("change", () => {
    editBloqueVenc.hidden = !editTieneVenc.checked;
    if (!editTieneVenc.checked) editFechaVenc.value = "";
  });
  btnEditarEscanear.addEventListener("click", async () => {
    const codigo = await leerCodigo();
    if (codigo) {
      editCodigo.value = codigo;
      editSucio = true;
    }
  });

  formEditar.addEventListener("submit", async (e) => {
    e.preventDefault();
    const valorPrecio = parsearMonto(editPrecio.value);
    const valorCantidad = Math.round(Number(editCantidad.value) || 0);
    if (!editNombre.value.trim()) {
      editMsg.textContent = "Escribí el nombre del producto.";
      editMsg.className = "message message-error";
      return;
    }
    if (isNaN(valorPrecio) || valorPrecio < 0) {
      editMsg.textContent = "Poné un precio válido.";
      editMsg.className = "message message-error";
      return;
    }
    if (editTieneVenc.checked && !editFechaVenc.value) {
      editMsg.textContent = "Marcaste que vence: poné la fecha de vencimiento.";
      editMsg.className = "message message-error";
      return;
    }
    btnEditarGuardar.disabled = true;
    btnEditarGuardar.textContent = "Guardando...";
    try {
      await actualizarProducto(editandoId, {
        nombre: editNombre.value.trim(),
        marca: editMarca.value.trim(),
        detalle: editDetalle.value.trim(),
        codigo_barras: editCodigo.value.trim(),
        rubro: editRubro.value,
        precio: valorPrecio,
        cantidad: Math.max(0, valorCantidad),
        tiene_vencimiento: editTieneVenc.checked,
        fecha_vencimiento: editTieneVenc.checked ? editFechaVenc.value : "",
      });
      modalEditar.cerrar();
      avisar("Cambios guardados.");
      await cargar();
    } catch (err) {
      editMsg.textContent = textoError(err);
      editMsg.className = "message message-error";
    } finally {
      btnEditarGuardar.disabled = false;
      btnEditarGuardar.textContent = "Guardar cambios";
    }
  });

  $("btnEliminar")?.addEventListener("click", async () => {
    const p = productos.find((x) => x.id === editandoId);
    if (!p || !await preguntar(`¿Eliminar "${p.nombre}"?`, { aceptar: "Eliminar", peligro: true })) return;
    try {
      await eliminarProducto(p.id);
      modalEditar.cerrar();
      avisar(`Eliminado: ${p.nombre}.`);
      await cargar();
    } catch (err) {
      avisar(textoError(err), "error");
    }
  });

  // =====================================================
  //  LISTA + BUSCADOR
  // =====================================================
  function render() {
    const items = filtrarPorTexto(filtrarPorRubro(productos, filtroRubro.value), buscador.value);
    contador.textContent = productos.length;
    lista.innerHTML = items.map((p) => `
      <li><button type="button" class="fila producto-item" data-edit="${escaparHTML(p.id)}">
        ${contenidoProducto(p, { conVencimiento: true })}
      </button></li>`).join("");
    listaVacia.hidden = items.length > 0;
    listaVacia.textContent = productos.length
      ? "Ningún producto coincide con la búsqueda."
      : "Todavía no cargaste productos. Tocá “Cargar escaneando” para empezar.";
  }
  lista.addEventListener("click", (e) => {
    const id = e.target.closest("[data-edit]")?.dataset.edit;
    const p = productos.find((x) => x.id === id);
    if (p) abrirEditar(p);
  });
  buscador.addEventListener("input", render);
  filtroRubro.addEventListener("change", render);

  function cargar(refrescar = true) {
    return datos("productos", listarProductos, (nuevos) => {
      productos = nuevos;
      render();
    }, refrescar);
  }
  return cargar(false);
}
