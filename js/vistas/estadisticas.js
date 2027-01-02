// =============================================================
//  ESTADÍSTICAS
// -------------------------------------------------------------
//  Calcula totales, promedios y dibuja gráficos con Chart.js.
//  Chart.js (js/vendor) se baja recién al entrar acá, sin
//  demorar los números, que se ven primero.
//
//  Filtros:
//   - Año  -> afecta el resumen anual, el gráfico mensual y la tabla.
//   - Mes  -> afecta el resumen mensual y la tabla.
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { avisar, preguntar, textoError } from "../nucleo/avisos.js";
import { listarGanancias, eliminarGanancia } from "../services/ganancias.service.js";
import { formatearMoneda, fechaLegible, fechaFriendly, nombreMes } from "../utils/format.js";
import { escaparHTML } from "../utils/html.js";
import { enPC } from "../utils/pantalla.js";
import { feriadosDelAnio, tipoDeDia } from "../utils/feriados.js";

// Colores para el gráfico día por día según el tipo de día.
const COLOR_DIA = {
  semana: "#f2c500", // amarillo (día común)
  finde: "#1f4fb8", // azul (fin de semana)
  feriado: "#b00c0c", // rojo (feriado)
};
const TEXTO_DIA = {
  semana: "Día de semana",
  finde: "Fin de semana",
  feriado: "Feriado",
};

const ROJO = "#b00c0c";
// $ 150 mil, $ 4,5 M: en el eje de un celular no entra el número completo.
const montoCorto = (v) => {
  const n = Math.abs(v) >= 1e6 ? [v / 1e6, " M"] : [v / 1e3, " mil"];
  return v === 0 ? "0" : "$ " + n[0].toLocaleString("es-AR", { maximumFractionDigits: 1 }) + n[1];
};
const muestra = (tipo) => `<span><i style="background:${COLOR_DIA[tipo]}"></i>${TEXTO_DIA[tipo]}</span>`;

export async function montar({ raiz, $, admin, datos, senal }) {
  raiz.innerHTML = `
    <div class="filtros parejos">
      <select id="filtroAnio" aria-label="Año"></select>
      <select id="filtroMes" aria-label="Mes"><option value="todos">Todos los meses</option></select>
    </div>
    <section class="numeros">
      <div class="numero"><span>Este mes</span><strong class="cifra" id="statMes">—</strong></div>
      <div class="numero"><span id="rotuloAnio">Este año</span><strong class="cifra" id="statAnio">—</strong></div>
      <div class="numero"><span>Promedio por día</span><strong class="cifra" id="statPromedio">—</strong></div>
      <div class="numero"><span>Días cargados</span><strong class="cifra" id="statDias">—</strong></div>
    </section>

    <section class="tarjeta grafico">
      <h2 id="tituloDiario">Día por día</h2>
      <p class="ayuda" id="ayudaDiario" hidden>Elegí un mes arriba para ver las ventas día por día.</p>
      <div id="wrapDiario">
        <div class="referencias">${muestra("semana")}${muestra("finde")}${muestra("feriado")}</div>
        <div class="lienzo"><canvas id="chartDiario" role="img" aria-label="Ganancia de cada día del mes"></canvas></div>
      </div>
    </section>
    <section class="tarjeta grafico">
      <h2>Mes por mes</h2>
      <div class="lienzo"><canvas id="chartMensual" role="img" aria-label="Ganancia de cada mes del año"></canvas></div>
    </section>
    <section class="tarjeta grafico">
      <h2>Cómo es un mes típico</h2>
      <p class="ayuda">La línea roja es el promedio de todos los meses: muestra en qué parte del mes se vende más. Tocá un mes para compararlo.</p>
      <div id="chipsMeses" class="chips"></div>
      <div class="lienzo"><canvas id="chartPromedio" role="img" aria-label="Promedio de ganancia por día del mes"></canvas></div>
    </section>
    <section class="tarjeta grafico">
      <h2>Año por año</h2>
      <div class="lienzo"><canvas id="chartAnual" role="img" aria-label="Ganancia de cada año"></canvas></div>
    </section>

    <h2 class="subtitulo">Detalle <span class="cuenta" id="tablaCuenta">0</span></h2>
    <ul class="lista" id="tablaBody"></ul>
    <p id="tablaVacia" class="vacio" hidden>No hay ganancias cargadas para este filtro.</p>`;

  // --- Estado en memoria ---
  let todas = [];
  let chartMensual = null;
  let chartAnual = null;
  let chartDiario = null;
  let chartPromedio = null;
  let graficos = false;

  // --- Referencias DOM ---
  const filtroAnio = $("filtroAnio");
  const filtroMes = $("filtroMes");
  const statMes = $("statMes");
  const statAnio = $("statAnio");
  const statDias = $("statDias");
  const statPromedio = $("statPromedio");
  const tablaBody = $("tablaBody");
  const tablaVacia = $("tablaVacia");
  const tituloDiario = $("tituloDiario");
  const ayudaDiario = $("ayudaDiario");
  const wrapDiario = $("wrapDiario");

  // Poblar selector de meses.
  for (let i = 0; i < 12; i++) {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = nombreMes(i);
    filtroMes.appendChild(opt);
  }

  // Helpers de extracción de partes de "YYYY-MM-DD".
  const anioDe = (iso) => Number(iso.slice(0, 4));
  const mesDe = (iso) => Number(iso.slice(5, 7)) - 1; // 0-11
  const diaDe = (iso) => Number(iso.slice(8, 10)); // 1-31

  let primeraVez = true;
  function cargar(refrescar = false) {
    return datos("ganancias", listarGanancias, (lista) => {
      todas = lista;
      const hoy = new Date();
      const elegido = primeraVez ? String(hoy.getFullYear()) : filtroAnio.value;
      const anios = new Set([...todas.map((g) => anioDe(g.fecha)), hoy.getFullYear()]);
      filtroAnio.innerHTML = [...anios].sort((a, b) => b - a)
        .map((a) => `<option value="${a}">${a}</option>`).join("");
      filtroAnio.value = elegido;
      if (primeraVez) filtroMes.value = String(hoy.getMonth());
      primeraVez = false;
      render();
    }, refrescar);
  }

  function render() {
    const anio = Number(filtroAnio.value);
    const mesSel = filtroMes.value; // "todos" o "0".."11"

    const delAnio = todas.filter((g) => anioDe(g.fecha) === anio);

    // --- Tarjetas ---
    const totalAnio = delAnio.reduce((s, g) => s + g.monto, 0);
    const mesActual = new Date().getMonth();
    const delMesActual = delAnio.filter((g) => mesDe(g.fecha) === mesActual);
    const totalMes = delMesActual.reduce((s, g) => s + g.monto, 0);

    statAnio.textContent = formatearMoneda(totalAnio);
    $("rotuloAnio").textContent = anio === new Date().getFullYear() ? "Este año" : `Año ${anio}`;
    statMes.textContent = formatearMoneda(totalMes);
    statDias.textContent = delAnio.length;
    statPromedio.textContent = formatearMoneda(
      delAnio.length ? Math.round(totalAnio / delAnio.length) : 0
    );

    // --- Tabla (respeta filtro de mes) ---
    const filas =
      mesSel === "todos"
        ? delAnio
        : delAnio.filter((g) => mesDe(g.fecha) === Number(mesSel));
    renderTabla(filas);

    // --- Gráficos (si Chart.js ya bajó) ---
    if (!graficos) return;
    renderChartMensual(delAnio, anio);
    renderChartAnual();
    renderChartDiario(delAnio, anio, mesSel);
    renderChartPromedio(delAnio);
  }

  function renderChartPromedio(delAnio) {
    // Promedio de ganancia por día del mes (posición 1..31), tomando todos
    // los meses del año. Solo se promedian los días que tienen registro.
    const suma = new Array(31).fill(0);
    const cuenta = new Array(31).fill(0);
    // Serie por mes: 31 posiciones, null donde no hay dato.
    const porMes = Array.from({ length: 12 }, () => new Array(31).fill(null));

    delAnio.forEach((g) => {
      const d = diaDe(g.fecha) - 1; // 0..30
      const m = mesDe(g.fecha);
      suma[d] += g.monto;
      cuenta[d] += 1;
      porMes[m][d] = (porMes[m][d] || 0) + g.monto;
    });

    const promedio = suma.map((s, i) => (cuenta[i] ? s / cuenta[i] : null));
    const labels = Array.from({ length: 31 }, (_, i) => i + 1);

    // Dataset principal: el promedio (línea roja gruesa).
    const datasets = [
      {
        label: "Promedio",
        data: promedio,
        borderColor: ROJO,
        backgroundColor: "rgba(176,12,12,.12)",
        borderWidth: 3,
        pointRadius: 3,
        pointBackgroundColor: ROJO,
        tension: 0.3,
        fill: true,
        spanGaps: true,
        order: 0,
      },
    ];

    // Una línea fina por mes con datos, oculta por defecto. Se prende/apaga
    // con los botones táctiles de arriba (no con la referencia de Chart.js).
    const meses = []; // { label, color, idx }
    for (let m = 0; m < 12; m++) {
      if (porMes[m].every((v) => v === null)) continue;
      const color = `hsl(${Math.round((m * 360) / 12)}, 70%, 52%)`;
      datasets.push({
        label: nombreMes(m),
        data: porMes[m],
        borderColor: color,
        backgroundColor: color,
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.3,
        spanGaps: true,
        hidden: true, // arranca oculta; el promedio es lo que se ve primero
        order: 1,
      });
      meses.push({ label: nombreMes(m), color, idx: datasets.length - 1 });
    }

    const ctx = $("chartPromedio");
    chartPromedio?.destroy();
    chartPromedio = new Chart(ctx, {
      type: "line",
      data: { labels, datasets },
      options: {
        ...chartOpciones(),
        plugins: {
          legend: { display: false }, // usamos botones propios, más táctiles
          tooltip: {
            callbacks: {
              title: (items) => `Día ${items[0].label} del mes`,
              label: (ctx) =>
                `${ctx.dataset.label}: ` + formatearMoneda(ctx.parsed.y),
            },
          },
        },
        scales: {
          ...chartOpciones().scales,
          x: { ...chartOpciones().scales.x, title: { display: true, text: "Día del mes" } },
        },
      },
    });

    // Botones para prender/apagar cada mes sobre el promedio.
    const chips = $("chipsMeses");
    chips.innerHTML = "";
    if (!meses.length) {
      chips.innerHTML =
        '<span class="ayuda">Todavía no hay meses cargados en este año.</span>';
      return;
    }
    meses.forEach(({ label, color, idx }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.setAttribute("aria-pressed", "false");
      btn.textContent = label;
      btn.style.setProperty("--c", color);
      btn.addEventListener("click", () => {
        const visible = chartPromedio.isDatasetVisible(idx);
        if (visible) chartPromedio.hide(idx);
        else chartPromedio.show(idx);
        btn.setAttribute("aria-pressed", String(!visible));
      });
      chips.appendChild(btn);
    });
  }

  function renderChartDiario(delAnio, anio, mesSel) {
    // Solo tiene sentido con un mes concreto elegido.
    if (mesSel === "todos") {
      chartDiario?.destroy();
      chartDiario = null;
      wrapDiario.hidden = true;
      ayudaDiario.hidden = false;
      tituloDiario.textContent = "Día por día";
      return;
    }

    const mes = Number(mesSel);
    wrapDiario.hidden = false;
    ayudaDiario.hidden = true;
    tituloDiario.textContent = `Día por día: ${nombreMes(mes)} ${anio}`;

    // Feriados del año (para pintar y explicar cada día).
    const feriados = feriadosDelAnio(anio);
    const mm = String(mes + 1).padStart(2, "0");

    // Cantidad de días del mes (el día 0 del mes siguiente = último día).
    const diasEnMes = new Date(anio, mes + 1, 0).getDate();
    const porDia = new Array(diasEnMes).fill(0);
    delAnio
      .filter((g) => mesDe(g.fecha) === mes)
      .forEach((g) => (porDia[diaDe(g.fecha) - 1] += g.monto));

    // Para cada día: su fecha ISO, color por tipo de día y texto del globito.
    const fechas = [];
    const colores = [];
    const detalleDia = [];
    for (let d = 1; d <= diasEnMes; d++) {
      const isoFecha = `${anio}-${mm}-${String(d).padStart(2, "0")}`;
      const tipo = tipoDeDia(isoFecha, feriados);
      fechas.push(isoFecha);
      colores.push(COLOR_DIA[tipo]);
      detalleDia.push(
        tipo === "feriado"
          ? `Feriado · ${feriados.get(isoFecha)}`
          : TEXTO_DIA[tipo]
      );
    }

    const ctx = $("chartDiario");
    chartDiario?.destroy();
    chartDiario = new Chart(ctx, {
      type: "bar",
      data: {
        labels: porDia.map((_, i) => i + 1),
        datasets: [
          {
            label: "Ganancia del día",
            data: porDia,
            backgroundColor: colores,
            borderColor: colores,
            borderWidth: 1,
            borderRadius: 5,
          },
        ],
      },
      options: {
        ...chartOpciones(),
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              // Título: fecha completa ("Viernes 11 de julio de 2026").
              title: (items) => fechaFriendly(fechas[items[0].dataIndex]),
              // Línea 1: ingreso del día.
              label: (ctx) => "Ingreso: " + formatearMoneda(ctx.parsed.y),
              // Línea 2: qué tipo de día es.
              afterLabel: (ctx) => detalleDia[ctx.dataIndex],
            },
          },
        },
        scales: {
          ...chartOpciones().scales,
          x: { ...chartOpciones().scales.x, title: { display: true, text: "Día del mes" } },
        },
      },
    });
  }

  function renderTabla(filas) {
    $("tablaCuenta").textContent = filas.length;
    tablaVacia.hidden = filas.length > 0;
    tablaBody.innerHTML = filas.map((g) => `
      <li class="fila">
        <div class="fila-texto"><strong>${fechaLegible(g.fecha)}</strong>${g.observacion ? `<span>${escaparHTML(g.observacion)}</span>` : ""}</div>
        <div class="fila-numero"><strong class="cifra">${formatearMoneda(g.monto)}</strong></div>
        ${admin ? `<button type="button" class="btn-icono" data-del="${g.fecha}" aria-label="Eliminar la ganancia del ${fechaLegible(g.fecha)}">${icono("borrar")}</button>` : ""}
      </li>`).join("");
  }
  tablaBody.addEventListener("click", async (e) => {
    const fecha = e.target.closest("[data-del]")?.dataset.del;
    if (!fecha) return;
    const seguro = await preguntar(`¿Eliminar la ganancia del ${fechaLegible(fecha)}?`, { aceptar: "Eliminar", peligro: true });
    if (!seguro) return;
    try {
      await eliminarGanancia(fecha);
      avisar("Ganancia eliminada.");
      await cargar(true);
    } catch (err) {
      avisar(textoError(err), "error");
    }
  });

  function renderChartMensual(delAnio, anio) {
    // Suma por mes (índices 0-11).
    const porMes = new Array(12).fill(0);
    delAnio.forEach((g) => (porMes[mesDe(g.fecha)] += g.monto));

    const ctx = $("chartMensual");
    chartMensual?.destroy();
    chartMensual = new Chart(ctx, {
      type: "bar",
      data: {
        labels: porMes.map((_, i) => nombreMes(i).slice(0, 3)),
        datasets: [
          {
            label: `Ganancia ${anio}`,
            data: porMes,
            backgroundColor: ROJO,
            borderRadius: 4,
          },
        ],
      },
      options: {
        ...chartOpciones(),
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => `${nombreMes(items[0].dataIndex)} ${anio}`,
              label: (ctx) => "Ganancia: " + formatearMoneda(ctx.parsed.y),
            },
          },
        },
      },
    });
  }

  function renderChartAnual() {
    // Suma por año (todos los registros).
    const mapa = {};
    todas.forEach((g) => {
      const a = anioDe(g.fecha);
      mapa[a] = (mapa[a] || 0) + g.monto;
    });
    const anios = Object.keys(mapa).sort();

    const ctx = $("chartAnual");
    chartAnual?.destroy();
    chartAnual = new Chart(ctx, {
      type: "line",
      data: {
        labels: anios,
        datasets: [
          {
            label: "Ganancia por año",
            data: anios.map((a) => mapa[a]),
            borderColor: ROJO,
            backgroundColor: "rgba(176,12,12,.15)",
            fill: true,
            tension: 0.3,
            pointRadius: 5,
          },
        ],
      },
      options: chartOpciones(),
    });
  }

  function chartOpciones() {
    return {
      responsive: true,
      animation: false,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            // Por defecto el globito muestra el monto en pesos.
            label: (ctx) => formatearMoneda(ctx.parsed.y),
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { callback: montoCorto, maxTicksLimit: 6 },
          grid: { color: "#e9e5e1" },
          border: { display: false },
        },
        x: { grid: { display: false }, ticks: enPC() ? { maxRotation: 0 } : {} },
      },
    };
  }

  // Eventos de filtros.
  filtroAnio.addEventListener("change", render);
  filtroMes.addEventListener("change", render);

  // Los números salen primero; los gráficos se suman cuando baja Chart.js.
  await Promise.all([
    cargar(),
    import("../vendor/chart.js").then(() => {
      if (senal.aborted) return;
      Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
      Chart.defaults.color = "#5f5753";
      Chart.defaults.font.size = enPC() ? 14 : 12;
      graficos = true;
      if (!primeraVez) render();
    }),
  ]);
}
