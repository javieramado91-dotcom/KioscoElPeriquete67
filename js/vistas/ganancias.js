// Cargar a mano el total de un día en que no se usó la caja:
// día, monto con teclado numérico, una nota opcional y guardar.

import { icono } from "../nucleo/iconos.js";
import { textoError } from "../nucleo/avisos.js";
import { ultimosDias } from "../components/ultimos-dias.js";
import { alEstarEnPC } from "../utils/pantalla.js";
import { listarGanancias, registrarGanancia } from "../services/ganancias.service.js";
import { hoyISO, formatearMoneda, fechaFriendly, parsearMonto } from "../utils/format.js";

export function montar({ raiz, $, user, datos, senal }) {
  raiz.innerHTML = `
    <form id="formGanancia" class="tarjeta formulario" novalidate>
      <div class="campo">
        <label for="fecha">¿De qué día?</label>
        <input type="date" id="fecha" required />
        <div class="ayuda" id="fechaTexto"></div>
      </div>
      <div class="campo">
        <label for="monto">¿Cuánto entró?</label>
        <div class="money-input grande">
          <span class="money-symbol">$</span>
          <input type="text" id="monto" inputmode="decimal" placeholder="0" autocomplete="off" />
        </div>
        <div class="ayuda" id="montoPreview" aria-live="polite"></div>
      </div>
      <div class="campo">
        <label for="observacion">¿Querés anotar algo? <span class="opcional">(opcional)</span></label>
        <textarea id="observacion" rows="2" maxlength="500" placeholder="Ej: día tranquilo, mucha venta..."></textarea>
      </div>
      <div id="msg" class="message" role="alert"></div>
      <button type="submit" class="btn btn-principal btn-grande" id="btnGuardar">Guardar</button>
    </form>

    <section class="tarjeta guardado" id="successPanel" hidden>
      ${icono("listo")}
      <h2>¡Guardado!</h2>
      <p>Anotaste</p>
      <strong class="cifra" id="successMonto"></strong>
      <p id="successFecha"></p>
      <button type="button" class="btn btn-principal btn-grande" id="btnOtro">Cargar otro día</button>
      <a href="estadisticas.html" data-seccion="estadisticas" class="btn btn-suave">Ver estadísticas</a>
    </section>

    <section class="panel solo-pc">
      <h2 class="subtitulo">Últimos 14 días</h2>
      <div id="dias"></div>
    </section>`;

  const form = $("formGanancia");
  const fecha = $("fecha");
  const monto = $("monto");
  const msg = $("msg");
  const btn = $("btnGuardar");

  const mostrarFecha = () => { $("fechaTexto").textContent = fechaFriendly(fecha.value); };
  const mostrarError = (texto) => {
    msg.textContent = texto;
    msg.className = texto ? "message message-error" : "message";
  };
  function limpiar() {
    form.reset();
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    fecha.max = hoyISO(); // no se cargan días futuros
    fecha.value = hoyISO(ayer); // lo de hoy lo suma la caja
    mostrarFecha();
    $("montoPreview").textContent = "";
    mostrarError("");
    btn.disabled = false;
    btn.textContent = "Guardar";
  }
  limpiar();

  // En la PC, al lado se ve lo ya cargado y qué días faltan.
  let mostrarDias = () => {};
  alEstarEnPC(() => {
    mostrarDias = (refrescar) => datos("ganancias", listarGanancias, (lista) => {
      $("dias").innerHTML = ultimosDias(lista, 14);
    }, refrescar);
    mostrarDias(false);
  }, senal);

  fecha.addEventListener("change", mostrarFecha);
  monto.addEventListener("input", () => {
    const n = parsearMonto(monto.value);
    $("montoPreview").textContent = monto.value && !isNaN(n) ? "Vas a guardar " + formatearMoneda(n) : "";
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    mostrarError("");
    const valor = parsearMonto(monto.value);
    if (!fecha.value) return mostrarError("Primero elegí el día.");
    if (isNaN(valor) || valor <= 0) return mostrarError("Escribí cuánta plata entró (un número mayor a 0).");

    btn.disabled = true;
    btn.textContent = "Guardando...";
    try {
      await registrarGanancia({ fecha: fecha.value, monto: valor, observacion: $("observacion").value, uid: user.id });
      $("successMonto").textContent = formatearMoneda(valor);
      $("successFecha").textContent = fechaFriendly(fecha.value);
      form.hidden = true;
      $("successPanel").hidden = false;
      mostrarDias(true);
    } catch (err) {
      // Caso típico: ya existe una ganancia para ese día.
      mostrarError(err?.message?.startsWith("Ya existe") ? err.message : textoError(err));
      btn.disabled = false;
      btn.textContent = "Guardar";
    }
  });

  $("btnOtro").addEventListener("click", () => {
    limpiar();
    $("successPanel").hidden = true;
    form.hidden = false;
    monto.focus();
  });
}
