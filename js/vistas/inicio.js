// Inicio: lo que entró hoy y en el mes, avisos de vencimientos y accesos.
// En la PC, en lugar de los accesos (ya están en el menú lateral) se ven la
// consulta de precios, los últimos días y quién debe. Eso lleva "solo-pc".

import { icono } from "../nucleo/iconos.js";
import { listarProductos } from "../services/productos.service.js";
import { listarGanancias } from "../services/ganancias.service.js";
import { listarCuentas, calcularSaldos } from "../services/cuentas.service.js";
import { ultimosDias } from "../components/ultimos-dias.js";
import { htmlConsulta, activarConsulta } from "../components/consulta-precio.js";
import { alEstarEnPC } from "../utils/pantalla.js";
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
const MAXIMO_DEUDORES = 5;

export function montar({ raiz, $, perfil, datos, senal }) {
  const hoy = hoyISO();
  raiz.innerHTML = `
    <p class="saludo"><strong>Hola${perfil?.nombre ? `, ${escaparHTML(perfil.nombre)}` : ""}</strong>
      <span>${fechaFriendly(hoy).replace("Hoy · ", "")}</span></p>

    <section class="consulta solo-pc">${htmlConsulta()}</section>

    <section class="caja-hoy" id="cajaHoy">
      <div class="caja-hoy-dia"><span>Hoy entró</span><strong class="cifra" id="hoyMonto">—</strong></div>
      <div class="caja-hoy-mes"><span>En ${nombreMes(Number(hoy.slice(5, 7)) - 1).toLowerCase()}</span><strong class="cifra" id="mesMonto">—</strong></div>
      <a href="ganancias.html" data-seccion="ganancias" class="btn btn-principal" id="btnCargarHoy" hidden>${icono("mas")} Cargar la ganancia de hoy</a>
    </section>

    <section class="panel solo-pc">
      <h2 class="subtitulo">Últimos 7 días</h2>
      <div id="dias"></div>
      <a href="estadisticas.html" data-seccion="estadisticas" class="ver-mas">Ver estadísticas ${icono("flecha")}</a>
    </section>

    <section class="panel solo-pc">
      <h2 class="subtitulo">Te deben <span class="cifra debe" id="deudaTotal"></span></h2>
      <div id="deudores"></div>
      <a href="cuentas.html" data-seccion="cuentas" class="ver-mas">Ver cuentas ${icono("flecha")}</a>
    </section>

    <section class="panel">
      <h2 class="subtitulo">Por vencer</h2>
      <div id="avisos"><div class="fila-espera"></div></div>
    </section>

    <h2 class="subtitulo solo-celular">Secciones</h2>
    <nav class="accesos solo-celular" aria-label="Accesos">
      ${ACCESOS.map(([id, ico, texto]) => `
        <a href="${id}.html" data-seccion="${id}">${icono(ico)}<span>${texto}</span></a>`).join("")}
    </nav>`;

  let productosListos = () => {};
  let productos = null;

  alEstarEnPC(() => {
    productosListos = activarConsulta($, senal);
    if (productos) productosListos(productos);
    return datos("cuentas", listarCuentas, ([clientes, movimientos]) => {
      const saldos = calcularSaldos(movimientos);
      const deudores = clientes
        .map((c) => ({ ...c, saldo: saldos[c.id] || 0 }))
        .filter((c) => c.saldo > 0.001)
        .sort((a, b) => b.saldo - a.saldo);
      $("deudaTotal").textContent = deudores.length ? formatearMoneda(deudores.reduce((s, c) => s + c.saldo, 0)) : "";
      $("deudores").innerHTML = deudores.length
        ? `<ul class="lista">${deudores.slice(0, MAXIMO_DEUDORES).map((c) => `
          <li><a href="cuentas.html" data-seccion="cuentas" data-accion="cliente:${escaparHTML(c.id)}" class="fila">
            <span class="fila-texto"><strong>${escaparHTML(c.nombre)}</strong></span>
            <strong class="cifra debe">${formatearMoneda(c.saldo)}</strong></a></li>`).join("")}</ul>`
        : `<p class="todo-bien">${icono("listo")} Nadie te debe.</p>`;
    });
  }, senal);

  return Promise.all([
    datos("ganancias", listarGanancias, (ganancias) => {
      const deHoy = ganancias.find((g) => g.fecha === hoy);
      const delMes = ganancias.filter((g) => g.fecha.startsWith(hoy.slice(0, 7)));
      $("hoyMonto").textContent = deHoy ? formatearMoneda(deHoy.monto) : "Sin cargar";
      $("mesMonto").textContent = formatearMoneda(delMes.reduce((s, g) => s + g.monto, 0));
      $("cajaHoy").classList.toggle("falta", !deHoy);
      $("btnCargarHoy").hidden = Boolean(deHoy);
      $("dias").innerHTML = ultimosDias(ganancias, 7);
    }),
    datos("productos", listarProductos, (nuevos) => {
      productos = nuevos;
      productosListos(productos);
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
