// Control de vencimientos: productos agrupados por urgencia y, dentro de
// cada grupo, ordenados por rubro.

import { icono } from "../nucleo/iconos.js";
import { listarProductos, filtrarPorTexto, filtrarPorRubro } from "../services/productos.service.js";
import { controlaVencimiento, descripcion, opcionesRubro } from "../components/producto.js";
import { estadoVencimiento, textoDias } from "../utils/vencimientos.js";
import { fechaLegible } from "../utils/format.js";
import { escaparHTML } from "../utils/html.js";

const GRUPOS = [
  ["vencido", "Vencidos"],
  ["pronto", "Vencen esta semana"],
  ["proximo", "Vencen este mes"],
  ["ok", "En fecha"],
  ["sinfecha", "Sin fecha cargada"],
];

export function montar({ raiz, $, datos }) {
  raiz.innerHTML = `
    <section class="numeros">
      <div class="numero vencido"><span>Vencidos</span><strong class="cifra" id="cVencidos">0</strong></div>
      <div class="numero pronto"><span>Esta semana</span><strong class="cifra" id="cSemana">0</strong></div>
      <div class="numero proximo"><span>Este mes</span><strong class="cifra" id="cMes">0</strong></div>
      <div class="numero"><span>En control</span><strong class="cifra" id="cTotal">0</strong></div>
    </section>
    <div class="filtros">
      <label class="buscador">${icono("buscar")}
        <input type="search" id="buscador" autocomplete="off" aria-label="Buscar producto" placeholder="Buscar producto" /></label>
      <select id="filtroRubro" aria-label="Rubro"><option value="todos">Todos los rubros</option>${opcionesRubro()}</select>
    </div>
    <div id="secciones" class="grupos"><div class="fila-espera"></div></div>
    <p id="vacio" class="vacio" hidden>No hay productos con vencimiento para mostrar. Al cargar un producto en Stock, marcá que tiene fecha de vencimiento.</p>`;

  let controlados = [];

  function resumir() {
    const dias = controlados.map((p) => estadoVencimiento(p.fecha_vencimiento).dias).filter((d) => d !== null);
    $("cVencidos").textContent = dias.filter((d) => d < 0).length;
    $("cSemana").textContent = dias.filter((d) => d >= 0 && d <= 7).length;
    $("cMes").textContent = dias.filter((d) => d >= 0 && d <= 30).length;
    $("cTotal").textContent = controlados.length;
  }

  function listar() {
    const items = filtrarPorTexto(filtrarPorRubro(controlados, $("filtroRubro").value), $("buscador").value)
      .map((p) => ({ p, e: estadoVencimiento(p.fecha_vencimiento) }));
    $("vacio").hidden = items.length > 0;
    $("secciones").innerHTML = GRUPOS.map(([clave, titulo]) => {
      const grupo = items.filter(({ e }) => e.clave === clave).sort((a, b) =>
        (a.p.rubro || "Otros").localeCompare(b.p.rubro || "Otros") || (a.e.dias ?? 9e9) - (b.e.dias ?? 9e9));
      if (!grupo.length) return "";
      return `<section class="grupo">
        <h2 class="subtitulo">${titulo} <span class="cuenta">${grupo.length}</span></h2>
        <ul class="lista">${grupo.map(({ p, e }) => `
          <li class="fila venc-item">
            <div class="fila-texto">
              <strong>${escaparHTML(p.nombre)}</strong>
              <span>${escaparHTML([descripcion(p), p.rubro || "Otros", `${p.cantidad ?? 0} u.`].filter(Boolean).join(" · "))}</span>
            </div>
            <div class="fila-numero">
              <span class="estado estado-${e.clave}">${textoDias(e.dias)}</span>
              <span>${p.fecha_vencimiento ? fechaLegible(p.fecha_vencimiento) : ""}</span>
            </div>
          </li>`).join("")}</ul></section>`;
    }).join("");
  }

  $("buscador").addEventListener("input", listar);
  $("filtroRubro").addEventListener("change", listar);

  return datos("productos", listarProductos, (productos) => {
    controlados = productos.filter(controlaVencimiento);
    resumir();
    listar();
  });
}
