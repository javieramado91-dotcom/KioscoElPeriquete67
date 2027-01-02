// =============================================================
//  CONSULTA DE PRECIOS
// -------------------------------------------------------------
//  Tres formas de encontrar el precio de un producto:
//   1. Escaneando el código de barras: con la pistola en la PC
//      (nucleo/pistola.js) o con la cámara en el celular.
//   2. Escribiendo el nombre, la marca o el código.
//   3. Filtrando por rubro.
//  Si el código no está cargado, se puede cargar en el momento.
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { avisar } from "../nucleo/avisos.js";
import {
  listarProductos,
  filtrarPorTexto,
  filtrarPorRubro,
  buscarEnListaPorCodigo,
} from "../services/productos.service.js";
import { escanearCodigo } from "../components/scanner.js";
import { alPasarPistola, usaPistola } from "../nucleo/pistola.js";
import { hayCapa } from "../nucleo/capa.js";
import { cargarEscaneando } from "../components/alta-rapida.js";
import { contenidoProducto, fichaPrecio, opcionesRubro } from "../components/producto.js";
import { enPC } from "../utils/pantalla.js";
import { limpiarCodigo, pareceCodigo } from "../utils/codigos.js";
import { escaparHTML } from "../utils/html.js";

export function montar({ raiz, $, user, datos, senal, accion }) {
  const pistola = usaPistola();
  raiz.innerHTML = `
    ${pistola ? "" : `<button type="button" class="btn btn-principal btn-grande" id="btnCodigo">${icono("escanear")} <span>Escanear producto</span></button>`}
    <section id="ficha" aria-live="polite"></section>
    <div class="filtros${pistola ? " consulta" : ""}">
      ${pistola ? "<h2>Consultar un precio</h2>" : ""}
      <label class="buscador">${icono("buscar")}
        <input type="search" id="buscador" autocomplete="off" enterkeyhint="search" aria-label="Buscar producto" placeholder="${pistola ? "Nombre o código del producto" : "Buscar por nombre"}" /></label>
      <select id="filtroRubro" aria-label="Rubro"><option value="todos">Todos los rubros</option>${opcionesRubro()}</select>
      ${pistola ? `<button type="button" class="btn btn-suave" id="btnCodigo">${icono("camara")} Usar la cámara</button>
      <p>Pasá la pistola por el código o escribí el nombre.</p>` : ""}
    </div>
    <ul class="lista" id="resultados"></ul>
    <p id="sinResultados" class="vacio" hidden></p>`;

  const buscador = $("buscador");
  const filtroRubro = $("filtroRubro");
  const ficha = $("ficha");
  let productos = null; // null hasta que llegan

  function listar(items, avisarVacio = true) {
    $("resultados").innerHTML = items.map((p) => `<li class="fila producto-item">${contenidoProducto(p)}</li>`).join("");
    $("sinResultados").hidden = !(avisarVacio && items.length === 0);
    $("sinResultados").textContent = productos?.length
      ? "No encontré ningún producto. Probá con otra palabra."
      : "Todavía no hay productos cargados. Escaneá el primero para cargarlo.";
  }

  function mostrarFicha(encontrados, codigo) {
    buscador.value = "";
    filtroRubro.value = "todos";
    listar([], false);
    if (encontrados.length) {
      ficha.innerHTML = encontrados.map(fichaPrecio).join("");
    } else {
      ficha.innerHTML = `
        <article class="tarjeta ficha-falta">
          <h2>Este producto todavía no está cargado</h2>
          <p>Código ${escaparHTML(codigo)}</p>
          <button type="button" class="btn btn-oscuro btn-grande" id="btnCargar">${icono("mas")} Cargarlo ahora</button>
        </article>`;
      $("btnCargar").addEventListener("click", () => cargar(codigo));
      if (pistola) $("btnCargar").focus(); // con Enter ya se empieza a cargar
    }
    if (!pistola) $("btnCodigo").querySelector("span").textContent = "Escanear otro";
  }

  async function cargar(codigo) {
    let ultimo = null;
    await cargarEscaneando({
      productos,
      uid: user.id,
      codigo,
      alGuardar: (p) => {
        productos.push(p);
        ultimo = p;
      },
    });
    if (pistola && !senal.aborted) buscador.focus();
    if (!ultimo) return;
    if (!senal.aborted) mostrarFicha([ultimo], ultimo.codigo_barras);
    traer();
  }

  async function buscarCodigo(codigo) {
    await listo;
    if (senal.aborted) return;
    if (!productos) return avisar("Todavía no pude traer los productos. Probá de nuevo.", "error");
    let encontrados = buscarEnListaPorCodigo(productos, codigo);
    if (!encontrados.length) {
      // Pudo cargarse recién desde otro celular: antes de decir que falta, miramos.
      await traer();
      encontrados = buscarEnListaPorCodigo(productos, codigo);
    }
    if (!senal.aborted) mostrarFicha(encontrados, codigo);
  }

  async function escanear() {
    const codigo = await escanearCodigo();
    if (codigo) await buscarCodigo(codigo);
  }
  $("btnCodigo").addEventListener("click", escanear);
  alPasarPistola((codigo) => {
    if (hayCapa()) return false;
    buscarCodigo(codigo);
  }, senal);

  function aplicarBusqueda() {
    ficha.innerHTML = "";
    const texto = buscador.value.trim();
    const rubro = filtroRubro.value;
    if (!productos) return;
    const delRubro = filtrarPorRubro(productos, rubro);
    const porNombre = filtrarPorTexto(delRubro, texto);
    listar(porNombre.length ? porNombre : buscarEnListaPorCodigo(delRubro, texto));
  }
  buscador.addEventListener("input", aplicarBusqueda);
  filtroRubro.addEventListener("change", aplicarBusqueda);
  buscador.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (pareceCodigo(buscador.value)) buscarCodigo(limpiarCodigo(buscador.value));
    else buscador.blur(); // baja el teclado para ver los resultados
  });

  // `listo` se cumple con lo primero que haya: la copia guardada o lo nuevo.
  let avisarListo;
  const listo = new Promise((r) => { avisarListo = r; });
  function traer(refrescar = true) {
    return datos("productos", listarProductos, (lista) => {
      productos = lista;
      avisarListo();
      if (!ficha.innerHTML) aplicarBusqueda(); // no tapa el precio recién escaneado
    }, refrescar).finally(avisarListo);
  }
  traer(false);

  if (accion === "escanear") escanear();
  else if (accion?.startsWith("codigo:")) buscarCodigo(accion.slice(7));
  else if (enPC()) buscador.focus();
}
