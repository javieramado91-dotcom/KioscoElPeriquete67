// Inicio: lo que entró hoy y en el mes, avisos de vencimientos y accesos.

import { icono } from "../nucleo/iconos.js";
import { listarProductos } from "../services/productos.service.js";
import { listarGanancias } from "../services/ganancias.service.js";
import { productosPorVencer, estadoVencimiento, textoDias } from "../utils/vencimientos.js";
import { formatearMoneda, hoyISO, fechaFriendly, nombreMes } from "../utils/format.js";
import { escaparHTML } from "../utils/html.js";

const ACCESOS = [
  ["precios", "escanear", "Consultar precios"],
  ["inventario", "stock", "Stock"],
  ["cuentas", "cuentas", "Cuentas corrientes"],
  ["vencimientos", "vencimientos", "Vencimientos"],
  ["ganancias", "ganancias", "Cargar ganancia"],
  ["estadisticas", "estadisticas", "Estadísticas"],
];
const MAXIMO_AVISOS = 5;

export function montar({ raiz, $, perfil, datos }) {
  const hoy = hoyISO();
  raiz.innerHTML = `
    <p class="saludo"><strong>Hola${perfil?.nombre ? `, ${escaparHTML(perfil.nombre)}` : ""}</strong>
      <span>${fechaFriendly(hoy).replace("Hoy · ", "")}</span></p>

    <section class="caja-hoy" id="cajaHoy">
      <div class="caja-hoy-dia"><span>Hoy entró</span><strong class="cifra" id="hoyMonto">—</strong></div>
      <div class="caja-hoy-mes"><span>En ${nombreMes(Number(hoy.slice(5, 7)) - 1).toLowerCase()}</span><strong class="cifra" id="mesMonto">—</strong></div>
      <a href="ganancias.html" data-seccion="ganancias" class="btn btn-principal" id="btnCargarHoy" hidden>${icono("mas")} Cargar la ganancia de hoy</a>
    </section>

    <h2 class="subtitulo">Por vencer</h2>
    <section id="avisos"><div class="fila-espera"></div></section>

    <h2 class="subtitulo">Secciones</h2>
    <nav class="accesos" aria-label="Accesos">
      ${ACCESOS.map(([id, ico, texto]) => `
        <a href="${id}.html" data-seccion="${id}">${icono(ico)}<span>${texto}</span></a>`).join("")}
    </nav>`;

  return Promise.all([
    datos("ganancias", listarGanancias, (ganancias) => {
      const deHoy = ganancias.find((g) => g.fecha === hoy);
      const delMes = ganancias.filter((g) => g.fecha.startsWith(hoy.slice(0, 7)));
      $("hoyMonto").textContent = deHoy ? formatearMoneda(deHoy.monto) : "Sin cargar";
      $("mesMonto").textContent = formatearMoneda(delMes.reduce((s, g) => s + g.monto, 0));
      $("cajaHoy").classList.toggle("falta", !deHoy);
      $("btnCargarHoy").hidden = Boolean(deHoy);
    }),
    datos("productos", listarProductos, (productos) => {
      const lista = productosPorVencer(productos, 7);
      if (!lista.length) {
        $("avisos").innerHTML = `<p class="todo-bien">${icono("listo")} Nada vence en los próximos 7 días.</p>`;
        return;
      }
      const filas = lista.slice(0, MAXIMO_AVISOS).map((p) => {
        const e = estadoVencimiento(p.fecha_vencimiento);
        return `
          <li class="fila aviso-item">
            <div class="fila-texto"><strong>${escaparHTML(p.nombre)}</strong><span>${escaparHTML(p.marca || p.rubro || "")}</span></div>
            <span class="estado estado-${e.clave}">${textoDias(e.dias)}</span>
          </li>`;
      }).join("");
      const resto = lista.length - MAXIMO_AVISOS;
      $("avisos").innerHTML = `<ul class="lista">${filas}</ul>
        <a href="vencimientos.html" data-seccion="vencimientos" class="ver-mas">${resto > 0 ? `Ver ${resto} más` : "Ver vencimientos"} ${icono("flecha")}</a>`;
    }),
  ]);
}
