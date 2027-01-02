// Caja del día: abrir a la mañana, anotar lo que paga cada cliente y cerrar a
// la noche. Pensada para anotar en segundos: importe, Enter y a otra cosa.

import { icono } from "../nucleo/iconos.js";
import { avisar, preguntar, textoError } from "../nucleo/avisos.js";
import { crearModal } from "../nucleo/capa.js";
import {
  abrirCaja, actualizarCaja, alCambiarCaja, anotarIngreso, cerrarCaja, corregirIngreso,
  verCaja,
} from "../services/caja.service.js";
import { leerImporte, situacionCaja } from "../utils/caja.js";
import { fechaFriendly, formatearMoneda, montoEditable } from "../utils/format.js";
import { escaparHTML } from "../utils/html.js";

const CADA = 20000;       // cada cuánto se mira si otro equipo anotó algo
const RARO = 300000;      // de acá para arriba pregunta: suele ser un cero de más
const conTeclado = matchMedia("(pointer: fine)").matches;

const horaDe = (iso) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
// "viernes 1 de enero"
const diaDe = (fecha) => {
  const texto = fechaFriendly(fecha).replace("Hoy · ", "").replace(/ de \d{4}$/, "").replace(",", "");
  return texto.charAt(0).toLowerCase() + texto.slice(1);
};
const cuantas = (n) => (n === 1 ? "1 anotación" : `${n} anotaciones`);

// Subir lleva un instante: se avisa solo si de verdad está esperando.
const demorada = (i) => !navigator.onLine || Date.now() - new Date(i.anotado_en) > 5000;

function filaIngreso(i) {
  if (i.cliente_id) { // pago de cuenta corriente: se corrige allá
    return `
      <li><a href="cuentas.html" data-seccion="cuentas" data-accion="cliente:${escaparHTML(i.cliente_id)}" class="fila caja-fila">
        <span class="caja-hora">${horaDe(i.anotado_en)}</span>
        <span class="fila-texto"><span>Pagó su cuenta${i.cliente ? ` · ${escaparHTML(i.cliente)}` : ""}</span></span>
        <strong class="cifra">${formatearMoneda(i.monto)}</strong>
        <span class="caja-lapiz">${icono("flecha")}</span></a></li>`;
  }
  if (i.venta) { // salió de un ticket: el detalle y la anulación están en Ventas
    return `
      <li><a href="ventas.html" data-seccion="ventas" data-accion="venta:${escaparHTML(i.id)}" class="fila caja-fila${i.anulado_en ? " quitado" : ""}">
        <span class="caja-hora">${horaDe(i.anotado_en)}</span>
        <span class="fila-texto"><span>Venta</span>${i.anulado_en ? '<span class="estado">Anulada</span>' : i.pendiente && demorada(i) ? '<span class="estado estado-pronto">Sin subir</span>' : ""}</span>
        <strong class="cifra">${formatearMoneda(i.monto)}</strong>
        <span class="caja-lapiz">${icono("flecha")}</span></a></li>`;
  }
  const estado = i.anulado_en ? '<span class="estado">Quitado</span>'
    : i.error ? `<span class="estado estado-vencido">${escaparHTML(i.error)}</span>`
    : i.pendiente && demorada(i) ? '<span class="estado estado-pronto">Sin subir</span>' : "";
  return `
    <li><button type="button" class="fila caja-fila${i.anulado_en ? " quitado" : ""}" data-ingreso="${escaparHTML(i.id)}">
      <span class="caja-hora">${horaDe(i.anotado_en)}</span>
      <span class="fila-texto">${estado}</span>
      <strong class="cifra">${formatearMoneda(i.monto)}</strong>
      <span class="caja-lapiz">${icono("editar")}</span></button></li>`;
}

export async function montar({ raiz, $, senal }) {
  raiz.innerHTML = `
    <div id="cajaAviso" class="message" role="status"></div>
    <div id="cajaCuerpo"><div class="fila-espera"></div></div>
    <p class="caja-a-mano">¿Faltó cargar un día? <a href="ganancias.html" data-seccion="ganancias">Cargalo a mano</a></p>

    <div class="modal-overlay" id="modalCorregir">
      <form class="modal-card" id="formCorregir" role="dialog" aria-modal="true" aria-labelledby="corregirTitulo" novalidate>
        <div class="modal-header">
          <h2 class="modal-titulo" id="corregirTitulo">Corregir</h2>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        <div class="campo">
          <label for="corregirMonto">¿Cuánto era?</label>
          <div class="money-input grande"><span class="money-symbol">$</span>
            <input type="text" id="corregirMonto" inputmode="decimal" autocomplete="off" /></div>
        </div>
        <div id="corregirMsg" class="message message-error" role="alert"></div>
        <div class="modal-acciones">
          <button type="submit" class="btn btn-principal btn-grande">Guardar el cambio</button>
          <button type="button" class="btn btn-suave" id="btnQuitar"></button>
        </div>
      </form>
    </div>

    <div class="modal-overlay" id="modalCerrar">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="cerrarTitulo">
        <div class="modal-header">
          <h2 class="modal-titulo" id="cerrarTitulo"></h2>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cancelar">${icono("cerrar")}</button>
        </div>
        <div id="cerrarCuerpo"></div>
      </div>
    </div>`;

  const cuerpo = $("cajaCuerpo");
  let dibujada = null;     // qué pantalla está armada; si no cambia, solo se actualizan los números
  let seguirCon = null;    // caja de otro día que eligió completar antes de cerrar
  let corrigiendo = null;
  let despuesDeCerrar = null;
  let todo = false;        // pidió ver la lista completa

  // ---------- Pantallas ----------
  function dibujar(vista = verCaja()) {
    if (!vista) return;
    const { caja } = vista;
    const s = situacionCaja(caja);
    const estado = s.estado === "vencida" && seguirCon === caja.id ? "abierta" : s.estado;
    const clave = `${estado}|${caja?.id}|${s.hoy}|${s.madrugada}`;
    if (clave !== dibujada) {
      dibujada = clave;
      todo = false;
      ({ abierta: pantallaAbierta, vencida: pantallaVencida, cerrada: pantallaCerrada, para_abrir: pantallaParaAbrir })[estado](vista, s);
    }
    numeros(vista);
  }

  function numeros(vista) {
    const total = $("cajaTotal");
    if (total) total.textContent = formatearMoneda(vista.total);
    const resumen = $("cajaResumen");
    if (resumen) resumen.textContent = `${cuantas(vista.cantidad)} · abierta desde las ${horaDe(vista.caja.abierta_en)}`;
    const lista = $("cajaLista");
    if (lista) {
      lista.innerHTML = vista.ingresos.map(filaIngreso).join("");
      $("cajaVacia").hidden = vista.ingresos.length > 0;
      $("btnVerTodo").hidden = vista.completo;
    }
    const aviso = $("cajaAviso");
    aviso.textContent = vista.sinSubir && !navigator.onLine
      ? `Sin internet. Seguí anotando: ${vista.sinSubir === 1 ? "hay 1 anotación guardada" : `hay ${vista.sinSubir} anotaciones guardadas`} en este equipo y se suben solas cuando vuelva.`
      : "";
  }

  const bloqueLista = (titulo) => `
    <section class="caja-anotado">
      <h2 class="subtitulo">${titulo}</h2>
      <ul class="lista" id="cajaLista"></ul>
      <p class="vacio" id="cajaVacia" hidden>Todavía no hay nada anotado.</p>
      <button type="button" class="btn btn-suave btn-grande" id="btnVerTodo" hidden>Ver todo lo anotado</button>
    </section>`;

  function pantallaAbierta({ caja }, { estado, hoy }) {
    cuerpo.innerHTML = `
      <div class="caja-tablero">
        <div class="caja-puesto">
          <section class="caja-hoy caja-marcador">
            <div><span>${caja.fecha === hoy ? "Hoy va" : `Caja del ${diaDe(caja.fecha)}`}</span>
              <strong class="cifra" id="cajaTotal" aria-live="polite"></strong></div>
            <span id="cajaResumen"></span>
          </section>
          <form class="tarjeta caja-anotar" id="formAnotar" novalidate>
            <label for="importe">¿Cuánto pagó el cliente?</label>
            <div class="caja-importe">
              <div class="money-input grande"><span class="money-symbol">$</span>
                <input type="text" id="importe" inputmode="decimal" enterkeyhint="done" placeholder="0" autocomplete="off" /></div>
              <button type="button" class="btn btn-suave" id="btnMas" aria-label="Sumar otro importe">${icono("mas")}</button>
            </div>
            <p class="caja-pista" id="pista" aria-live="polite"></p>
            <button type="submit" class="btn btn-grande btn-anotar">Anotar</button>
            <p class="ayuda">Lo que cobrás en <a href="ventas.html" data-seccion="ventas">Ventas</a> ya se suma solo: acá no lo anotes de nuevo.</p>
          </form>
          <button type="button" class="btn btn-oscuro btn-grande" id="btnCerrarCaja">Cerrar la caja</button>
        </div>
        ${bloqueLista("Lo último que anotaste")}
      </div>`;
    if (estado === "vencida") $("btnCerrarCaja").textContent = `Cerrar la del ${diaDe(caja.fecha)}`;

    const importe = $("importe");
    const pista = $("pista");
    const decir = (html, clase = "") => { pista.className = `caja-pista ${clase}`; pista.innerHTML = html; };
    const ayudar = () => {
      const r = leerImporte(importe.value);
      // Mientras escribe no se corrige; solo se muestra cómo queda la suma.
      if (r.monto && importe.value.includes("+")) decir(`Son ${formatearMoneda(r.monto)}`);
      else if (r.monto >= 1000) decir(formatearMoneda(r.monto));
      else if (importe.value) decir("");
    };
    importe.addEventListener("input", ayudar);
    $("btnMas").addEventListener("click", () => {
      if (importe.value && !/\+\s*$/.test(importe.value)) importe.value += "+";
      importe.focus();
      ayudar();
    });
    $("formAnotar").addEventListener("submit", async (e) => {
      e.preventDefault();
      // La pantalla pudo quedar abierta toda la noche: no anotar en la de ayer.
      if (!seguirCon && situacionCaja(caja).estado !== "abierta") return dibujar();
      const r = leerImporte(importe.value);
      if (r.codigo) importe.value = "";
      if (!r.monto) return decir(r.error || "Escribí cuánto pagó.", "mal");
      if (r.monto >= RARO && !(await preguntar(`¿Anoto ${formatearMoneda(r.monto)}? Es más de lo común para una compra.`, { aceptar: "Sí, anotar", cancelar: "Corregir" }))) {
        return importe.focus();
      }
      importe.value = "";
      todo = false;
      const id = anotarIngreso({ monto: r.monto, caja_id: caja.id });
      decir(`${icono("ok")} Anotado ${formatearMoneda(r.monto)} <button type="button" data-deshacer="${id}">Deshacer</button>`, "bien");
      importe.focus();
    });
    pista.addEventListener("click", async (e) => {
      const { deshacer } = e.target.dataset;
      if (!deshacer) return;
      decir("");
      importe.focus();
      if (await corregir(deshacer, { quitar: true })) decir("Listo, no se suma.");
    });
    $("btnCerrarCaja").addEventListener("click", () => {
      if (!importe.value.trim()) return pedirCierre();
      decir("Esto quedó escrito sin anotar. Anotalo o borralo antes de cerrar.", "mal");
      importe.focus();
    });
    if (conTeclado) importe.focus();
  }

  function pantallaVencida({ caja }) {
    const dia = diaDe(caja.fecha);
    cuerpo.innerHTML = `
      <section class="tarjeta guardado">
        ${icono("alerta")}
        <h2>Quedó abierta la caja del ${dia}</h2>
        <strong class="cifra" id="cajaTotal"></strong>
        <p id="cajaResumen"></p>
        <button type="button" class="btn btn-grande btn-anotar" id="btnCerrarYAbrir">Cerrarla y abrir la de hoy</button>
        <button type="button" class="btn btn-suave" id="btnCompletar">Falta anotar algo del ${dia}</button>
      </section>`;
    $("btnCerrarYAbrir").addEventListener("click", () => pedirCierre(() => abrir(false)));
    $("btnCompletar").addEventListener("click", () => { seguirCon = caja.id; dibujar(); });
  }

  function pantallaCerrada({ caja }, { hoy, madrugada }) {
    const esDeHoy = caja.fecha === hoy;
    cuerpo.innerHTML = `
      <div class="caja-tablero">
        <section class="tarjeta guardado">
          ${icono("listo")}
          <h2>Caja cerrada</h2>
          <strong class="cifra" id="cajaTotal"></strong>
          <p>Total del ${diaDe(caja.fecha)}</p>
          ${madrugada && !esDeHoy ? '<button type="button" class="btn btn-grande btn-anotar" data-abrir="hoy">Abrir la de hoy</button>' : ""}
          <button type="button" class="btn btn-suave" data-abrir="${esDeHoy ? "hoy" : "ayer"}">Volver a abrirla</button>
        </section>
        ${bloqueLista("Lo que anotaste")}
      </div>`;
  }

  function pantallaParaAbrir({ caja }, { hoy, ayer, madrugada }) {
    const ultima = caja && `
      <p class="caja-ultima">La última fue la del ${diaDe(caja.fecha)}: <strong id="cajaTotal"></strong>
        <button type="button" id="btnVerUltima">Ver o corregir</button></p>`;
    cuerpo.innerHTML = `
      <section class="tarjeta guardado">
        ${icono("caja")}
        <h2>La caja está cerrada</h2>
        <p>Abrila y andá anotando lo que paga cada cliente. Se suma solo.</p>
        ${madrugada ? `
          <button type="button" class="btn btn-grande btn-anotar" data-abrir="hoy">Abrir la de hoy, ${diaDe(hoy)}</button>
          <button type="button" class="btn btn-grande btn-suave" data-abrir="ayer">Abrir la de ayer, ${diaDe(ayer)}</button>`
        : '<button type="button" class="btn btn-grande btn-anotar" data-abrir="hoy">Abrir la caja</button>'}
      </section>
      ${ultima || ""}
      <div id="ultimaLista"></div>`;
    $("btnVerUltima")?.addEventListener("click", (e) => {
      e.target.remove();
      $("ultimaLista").innerHTML = bloqueLista(`Lo del ${diaDe(caja.fecha)}`);
      numeros(verCaja());
    });
  }

  // ---------- Abrir ----------
  async function abrir(esAyer) {
    const botones = cuerpo.querySelectorAll("button");
    botones.forEach((b) => { b.disabled = true; });
    try {
      await abrirCaja({ ayer: esAyer });
    } catch (error) {
      avisar(textoError(error), "error");
    }
    botones.forEach((b) => { b.disabled = false; });
  }

  // ---------- Corregir ----------
  const modalCorregir = crearModal($("modalCorregir"), { alCerrar: () => { corrigiendo = null; } });
  async function corregir(id, cambio) {
    try {
      await corregirIngreso(id, cambio);
      if (todo) actualizar().catch(() => {}); // que no se vuelva a achicar la lista
      return true;
    } catch (error) {
      avisar(textoError(error), "error");
      return false;
    }
  }
  function abrirCorreccion(id) {
    const ingreso = verCaja().ingresos.find((i) => i.id === id);
    if (!ingreso) return;
    corrigiendo = ingreso;
    $("corregirTitulo").textContent = `Anotado a las ${horaDe(ingreso.anotado_en)}`;
    $("corregirMonto").value = montoEditable(Number(ingreso.monto));
    $("corregirMsg").textContent = "";
    $("btnQuitar").innerHTML = ingreso.anulado_en ? `${icono("reintentar")} Volver a sumarlo` : `${icono("borrar")} Quitarlo, no va`;
    modalCorregir.abrir();
    $("corregirMonto").select();
  }
  $("formCorregir").addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = leerImporte($("corregirMonto").value);
    if (!r.monto) { $("corregirMsg").textContent = r.error || "Escribí el importe."; return; }
    const { id, anulado_en } = corrigiendo;
    modalCorregir.cerrar();
    if (await corregir(id, { monto: r.monto, quitar: anulado_en ? false : null })) avisar("Corregido");
  });
  $("btnQuitar").addEventListener("click", async () => {
    const { id, anulado_en } = corrigiendo;
    modalCorregir.cerrar();
    if (await corregir(id, { quitar: !anulado_en })) avisar(anulado_en ? "Vuelve a sumar" : "Quitado. Si fue sin querer, tocalo y volvé a sumarlo.");
  });

  // ---------- Cerrar ----------
  const modalCerrar = crearModal($("modalCerrar"));
  function pedirCierre(despues = null) {
    despuesDeCerrar = despues;
    const { caja, total, cantidad } = verCaja();
    const dia = diaDe(caja.fecha);
    $("cerrarTitulo").textContent = `Cerrar la caja del ${dia}`;
    $("cerrarCuerpo").innerHTML = `
      <div class="cuenta-saldo al-dia"><strong class="cifra">${formatearMoneda(total)}</strong><span>${cuantas(cantidad)}</span></div>
      <p class="caja-explica">${total > 0 ? `Queda guardado como la ganancia del ${dia}.` : "No hay nada anotado: se cierra sin guardar ganancia."}</p>
      <div class="modal-acciones">
        <button type="button" class="btn btn-principal btn-grande" data-cierre="">Cerrar la caja</button>
        <button type="button" class="btn btn-suave" data-cerrar>Todavía no</button>
      </div>`;
    modalCerrar.abrir();
  }

  async function cerrar(siHay) {
    const { caja, total } = verCaja();
    const botones = $("cerrarCuerpo").querySelectorAll("button");
    botones.forEach((b) => { b.disabled = true; });
    let r;
    try {
      r = await cerrarCaja({ id: caja.id, total, siHay });
    } catch (error) {
      avisar(textoError(error), "error");
      botones.forEach((b) => { b.disabled = false; });
      return;
    }
    if (r.resultado === "sin_subir") {
      modalCerrar.cerrar();
      avisar("No hay internet. Lo anotado está guardado: cerrá la caja cuando vuelva.", "error");
    } else if (r.resultado === "cambio") {
      pedirCierre(despuesDeCerrar);
      avisar("Se anotó algo más desde otro equipo. Fijate el total nuevo.");
    } else if (r.resultado === "ya_cargada") {
      $("cerrarCuerpo").innerHTML = `
        <p class="caja-explica">Para el ${diaDe(caja.fecha)} ya había una ganancia cargada a mano. ¿Cuál dejamos?</p>
        <div class="modal-acciones">
          <button type="button" class="btn btn-principal btn-grande" data-cierre="caja">La de la caja: ${formatearMoneda(r.total)}</button>
          <button type="button" class="btn btn-suave btn-grande" data-cierre="mano">La cargada a mano: ${formatearMoneda(r.a_mano)}</button>
          <button type="button" class="btn btn-suave" data-cerrar>Todavía no cierro</button>
        </div>`;
    } else {
      modalCerrar.cerrar();
      seguirCon = null;
      avisar(`Caja del ${diaDe(caja.fecha)} cerrada`);
      await despuesDeCerrar?.();
    }
  }
  $("cerrarCuerpo").addEventListener("click", (e) => {
    const boton = e.target.closest("[data-cierre]");
    if (boton) cerrar(boton.dataset.cierre || null);
  });

  cuerpo.addEventListener("click", async (e) => {
    const boton = e.target.closest("button");
    if (boton?.dataset.abrir) return abrir(boton.dataset.abrir === "ayer");
    if (boton?.dataset.ingreso) return abrirCorreccion(boton.dataset.ingreso);
    if (boton?.id === "btnVerTodo") {
      todo = true;
      await actualizar().catch((error) => avisar(textoError(error), "error"));
    }
  });

  // ---------- Al día con los otros equipos ----------
  const actualizar = async () => {
    if (document.hidden) return;
    try {
      await actualizarCaja({ todo });
    } catch (error) {
      console.warn("No se pudo actualizar la caja:", error);
      if (!verCaja()) throw error;
      dibujar(); // sin conexión: lo último que se vio, más lo anotado acá
    }
  };
  alCambiarCaja(dibujar, senal);
  const reloj = setInterval(() => actualizar().catch(() => {}), CADA);
  senal.addEventListener("abort", () => clearInterval(reloj));
  for (const [quien, evento] of [[document, "visibilitychange"], [window, "online"], [window, "offline"]]) {
    quien.addEventListener(evento, () => actualizar().catch(() => {}), { signal: senal });
  }

  dibujar();
  try {
    await actualizar();
  } catch (error) {
    if (senal.aborted) return;
    dibujada = null;
    cuerpo.innerHTML = `
      <div class="sin-conexion">${icono("sinConexion")}<h2>No pude abrir la caja</h2><p>${escaparHTML(textoError(error))}</p>
        <button type="button" class="btn btn-principal" id="btnReintentar">${icono("reintentar")} Probar de nuevo</button></div>`;
    $("btnReintentar").addEventListener("click", () => actualizar().catch((e) => avisar(textoError(e), "error")));
  }
}
