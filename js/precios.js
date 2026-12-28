// =============================================================
//  CONTROLADOR DE CONSULTA DE PRECIOS
// -------------------------------------------------------------
//  Tres formas de encontrar el precio de un producto:
//   1. Escaneando el código de barras (cámara, o lector USB /
//      Bluetooth: escribe el código en el buscador y da Enter).
//   2. Escribiendo el nombre, la marca o el código.
//   3. Filtrando por rubro.
//  Si el código no está cargado, se puede cargar en el momento.
//
//  precios.html?escanear=1 abre directo la cámara (acceso
//  directo "Escanear precio" del ícono en el celular).
// =============================================================

import { protegerPagina } from "./utils/guards.js";
import { montarLayout } from "./components/navbar.js";
import {
  listarProductos,
  filtrarPorTexto,
  filtrarPorRubro,
  buscarEnListaPorCodigo,
} from "./services/productos.service.js";
import { escanearCodigo } from "./components/scanner.js";
import { cargarEscaneando } from "./components/alta-rapida.js";
import { formatearMoneda } from "./utils/format.js";
import { limpiarCodigo, pareceCodigo } from "./utils/codigos.js";
import { RUBROS } from "./utils/rubros.js";
import { escaparHTML } from "./utils/html.js";

(async function init() {
  const { user, perfil } = await protegerPagina();

  const contenido = document.createElement("div");
  contenido.innerHTML = `
    <header class="page-header">
      <h1>🔖 Consultar precios</h1>
      <p class="muted">Escaneá el producto o buscalo por nombre.</p>
    </header>

    <button type="button" class="btn btn-primary btn-grande btn-alta btn-escanear" id="btnCodigo">
      📷 Escanear producto
    </button>

    <section id="ficha" aria-live="polite"></section>

    <div class="buscador buscador-grande">
      <input type="search" id="buscador" autocomplete="off" enterkeyhint="search"
             aria-label="Buscar producto" placeholder="🔎 Buscar por nombre..." />
    </div>
    <div class="filtro-rubro">
      <select id="filtroRubro" aria-label="Rubro">
        <option value="todos">🏷️ Todos los rubros</option>
        ${RUBROS.map((r) => `<option value="${r}">${r}</option>`).join("")}
      </select>
    </div>

    <div id="msg" class="message"></div>

    <section class="lista-productos" id="resultados"></section>
    <div id="sinResultados" class="empty-state" hidden>
      No encontré ningún producto. Probá con otra palabra.
    </div>
  `;

  montarLayout({ activo: "precios", perfil, contenido });

  const buscador = document.getElementById("buscador");
  const filtroRubro = document.getElementById("filtroRubro");
  const btnCodigo = document.getElementById("btnCodigo");
  const ficha = document.getElementById("ficha");
  const msg = document.getElementById("msg");
  const resultados = document.getElementById("resultados");
  const sinResultados = document.getElementById("sinResultados");

  let productos = [];

  function mostrarError(texto) {
    msg.textContent = texto;
    msg.className = texto ? "message message-error" : "message";
  }

  const descripcion = (p) => [p.marca, p.detalle].filter(Boolean).join(" · ");

  function render(items, mostrarVacio = true) {
    resultados.innerHTML = "";
    sinResultados.hidden = !(mostrarVacio && items.length === 0);
    items.forEach((p) => {
      const div = document.createElement("div");
      div.className = "producto-item";
      div.innerHTML = `
        <div class="producto-info">
          <div class="producto-nombre">${escaparHTML(p.nombre)}</div>
          <div class="producto-extra">${escaparHTML(descripcion(p) || "—")}</div>
          <div class="producto-tags">
            <span class="rubro-chip">🏷️ ${escaparHTML(p.rubro || "Otros")}</span>
            <span class="rubro-chip">📦 ${p.cantidad ?? 0} u.</span>
          </div>
        </div>
        <div class="producto-precio grande">${formatearMoneda(p.precio)}</div>
      `;
      resultados.appendChild(div);
    });
  }

  // ---------- Resultado del escaneo ----------
  function mostrarFicha(encontrados, codigo) {
    buscador.value = "";
    filtroRubro.value = "todos";
    render([], false);
    if (encontrados.length) {
      ficha.innerHTML = encontrados.map((p) => `
        <article class="ficha-precio">
          <h2>${escaparHTML(p.nombre)}</h2>
          <p>${escaparHTML(descripcion(p))}</p>
          <div class="ficha-monto">${formatearMoneda(p.precio)}</div>
          <p>${p.cantidad > 0 ? `Quedan ${p.cantidad} en stock` : "Sin stock cargado"}</p>
        </article>`).join("");
    } else {
      ficha.innerHTML = `
        <article class="ficha-precio ficha-falta">
          <h2>Este producto todavía no está cargado</h2>
          <p>Código ${escaparHTML(codigo)}</p>
          <button type="button" class="btn btn-primary btn-grande" id="btnCargar">Cargarlo ahora</button>
        </article>`;
      document.getElementById("btnCargar").addEventListener("click", () => cargar(codigo));
    }
    btnCodigo.textContent = "📷 Escanear otro";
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
    if (ultimo) mostrarFicha([ultimo], ultimo.codigo_barras);
  }

  async function buscarCodigo(codigo) {
    mostrarError("");
    try {
      await carga;
    } catch {
      return mostrarError("No pude traer los productos. Revisá la conexión y volvé a entrar.");
    }
    mostrarFicha(buscarEnListaPorCodigo(productos, codigo), codigo);
    ficha.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  async function escanear() {
    const codigo = await escanearCodigo();
    if (codigo) await buscarCodigo(codigo);
  }
  btnCodigo.addEventListener("click", escanear);

  // ---------- Buscar escribiendo y/o por rubro ----------
  function aplicarBusqueda() {
    mostrarError("");
    ficha.innerHTML = "";
    const texto = buscador.value.trim();
    const rubro = filtroRubro.value;
    if (!texto && rubro === "todos") return render([], false);
    const delRubro = filtrarPorRubro(productos, rubro);
    const porNombre = filtrarPorTexto(delRubro, texto);
    render(porNombre.length ? porNombre : buscarEnListaPorCodigo(delRubro, texto));
  }
  buscador.addEventListener("input", aplicarBusqueda);
  filtroRubro.addEventListener("change", aplicarBusqueda);
  buscador.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && pareceCodigo(buscador.value)) {
      e.preventDefault();
      buscarCodigo(limpiarCodigo(buscador.value));
    }
  });

  const carga = listarProductos().then((lista) => { productos = lista; });
  carga.catch((err) => {
    console.error("No se pudieron traer los productos:", err);
    mostrarError("No pude traer los productos. Revisá la conexión y volvé a entrar.");
  });

  if (new URLSearchParams(location.search).has("escanear")) {
    history.replaceState(null, "", location.pathname);
    escanear();
  }
})();
