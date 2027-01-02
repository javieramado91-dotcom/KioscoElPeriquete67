// =============================================================
//  CUENTAS CORRIENTES (fiado)
// -------------------------------------------------------------
//  - Lista de clientes con avatar, saldo y última actividad.
//  - Resumen, buscador, filtros (todos / deben / al día) y orden.
//  - Detalle del cliente: saldo grande, totales, acciones rápidas
//    (fiar, cobrar, saldar cuenta, recordatorio por WhatsApp),
//    e historial con saldo corriente.
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { crearModal } from "../nucleo/capa.js";
import { avisar, preguntar, textoError } from "../nucleo/avisos.js";
import {
  listarCuentas,
  agregarCliente,
  actualizarCliente,
  eliminarCliente,
  agregarMovimiento,
  eliminarMovimiento,
  agregarNota,
  actualizarNota,
  eliminarNota,
} from "../services/cuentas.service.js";
import { formatearMoneda, parsearMonto, hoyISO, fechaLegible } from "../utils/format.js";
import { escaparHTML } from "../utils/html.js";

const PALETA = ["#b00c0c", "#9a5200", "#0e6b80", "#6330b8", "#166b39", "#a01552", "#1f4fb8", "#5b4a42"];

function inicial(nombre) { return (nombre || "?").trim().charAt(0).toUpperCase() || "?"; }
function colorAvatar(nombre) {
  let h = 0;
  for (const ch of (nombre || "")) h = (h + ch.charCodeAt(0)) % PALETA.length;
  return PALETA[h];
}
function msAt(m) {
  const t = m.fecha_creacion;
  if (t && typeof t.toMillis === "function") return t.toMillis();
  if (t && t.seconds) return t.seconds * 1000;
  if (typeof t === "string") {
    const parsed = Date.parse(t);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}
// Link de WhatsApp (Argentina): deja el mensaje listo, el usuario lo envía.
function waLink(telefono, texto) {
  let d = (telefono || "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("0")) d = d.slice(1);
  if (d.startsWith("15")) d = d.slice(2); // saca el 15 local
  if (!d.startsWith("54")) d = "549" + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}

export function montar({ raiz, $, user, admin, datos, accion }) {
  raiz.innerHTML = `
    <section class="numeros tres">
      <div class="numero vencido ancho"><span>Total a cobrar</span><strong class="cifra" id="cTotal">$ 0</strong></div>
      <div class="numero"><span>Deben</span><strong class="cifra" id="cDeudores">0</strong></div>
      <div class="numero"><span>Clientes</span><strong class="cifra" id="cClientes">0</strong></div>
    </section>
    <div class="acciones">
      <button type="button" class="btn btn-principal btn-grande" id="btnNuevoCliente">${icono("persona")} Nuevo cliente</button>
    </div>
    <div class="filtros">
      <label class="buscador">${icono("buscar")}
        <input type="search" id="buscador" autocomplete="off" aria-label="Buscar cliente" placeholder="Buscar cliente" /></label>
      <select id="orden" aria-label="Ordenar">
        <option value="deuda">Más deuda primero</option>
        <option value="nombre">Nombre A-Z</option>
        <option value="reciente">Actividad reciente</option>
      </select>
    </div>
    <div class="chips" id="filtroChips">
      <button type="button" class="chip" aria-pressed="true" data-filtro="todos">Todos</button>
      <button type="button" class="chip" aria-pressed="false" data-filtro="deben">Deben</button>
      <button type="button" class="chip" aria-pressed="false" data-filtro="aldia">Al día</button>
    </div>
    <ul class="lista" id="listaClientes"><li class="fila-espera"></li></ul>
    <p id="listaVacia" class="vacio" hidden></p>

    <!-- Nuevo / editar cliente -->
    <div class="modal-overlay" id="modalCliente">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalClienteTitulo">
        <div class="modal-header">
          <h2 class="modal-titulo" id="modalClienteTitulo">Nuevo cliente</h2>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        <form id="formCliente" novalidate>
          <div class="campo">
            <label for="clNombre">Nombre y apellido</label>
            <input type="text" id="clNombre" maxlength="80" autocomplete="off" placeholder="Ej: María González" />
          </div>
          <div class="campo">
            <label for="clTelefono">Teléfono <span class="opcional">(para WhatsApp)</span></label>
            <input type="text" id="clTelefono" maxlength="40" inputmode="tel" autocomplete="off" placeholder="Ej: 11 5555-5555" />
          </div>
          <div class="campo">
            <label for="clNotas">Notas <span class="opcional">(opcional)</span></label>
            <textarea id="clNotas" rows="2" maxlength="300" placeholder="Ej: vecina, paga los viernes"></textarea>
          </div>
          <div id="clMsg" class="message" role="alert"></div>
          <div class="modal-acciones">
            <button type="submit" class="btn btn-principal btn-grande" id="btnClienteGuardar">Guardar</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Detalle de la cuenta -->
    <div class="modal-overlay" id="modalDetalle">
      <div class="modal-card modal-detalle" role="dialog" aria-modal="true" aria-labelledby="detNombre">
        <div class="modal-header">
          <div class="detalle-cliente">
            <div class="cliente-avatar" id="detAvatar">?</div>
            <div>
              <h2 class="modal-titulo" id="detNombre">Cuenta</h2>
              <div class="suave" id="detContacto"></div>
            </div>
          </div>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        <div class="detalle-cuenta">
        <div class="cuenta-saldo" id="detSaldoBox">
          <span>Saldo actual</span>
          <strong class="cifra" id="detSaldo">$ 0</strong>
          <small id="detMini"></small>
        </div>
        <div class="detalle-acciones">
          <button type="button" id="actFiar">${icono("fiar")}<span>Fiar</span></button>
          <button type="button" id="actPago">${icono("cobrar")}<span>Cobrar</span></button>
          <button type="button" id="actSaldar">${icono("listo")}<span>Saldar</span></button>
          <button type="button" id="actWa">${icono("mensaje")}<span>WhatsApp</span></button>
        </div>
        <div class="mov-form" id="movForm" hidden>
          <h3 id="movFormTitulo"></h3>
          <div class="campo">
            <label for="movMonto">Monto</label>
            <div class="money-input"><span class="money-symbol">$</span>
              <input type="text" id="movMonto" inputmode="decimal" placeholder="0" autocomplete="off" /></div>
          </div>
          <div class="dos">
            <div class="campo"><label for="movFecha">Fecha</label><input type="date" id="movFecha" /></div>
            <div class="campo"><label for="movDetalle">Detalle <span class="opcional">(opcional)</span></label>
              <input type="text" id="movDetalle" maxlength="120" autocomplete="off" placeholder="Ej: pan, gaseosa" /></div>
          </div>
          <div id="movMsg" class="message" role="alert"></div>
          <div class="modal-acciones">
            <button type="button" class="btn btn-principal btn-grande" id="btnMovGuardar">Registrar</button>
            <button type="button" class="btn btn-suave" id="btnMovCancelar">Cancelar</button>
          </div>
        </div>

        <h3 class="subtitulo">Pizarra</h3>
        <p class="ayuda">Para anotar envases que debe, encargues o recordatorios.</p>
        <div class="pizarra-add">
          <input type="text" id="notaTexto" maxlength="140" autocomplete="off" aria-label="Nueva anotación" placeholder="Ej: debe 3 botellas de litro" />
          <button type="button" class="btn btn-suave" id="btnNota">${icono("pin")} Anotar</button>
        </div>
        <div id="listaNotas" class="pizarra-lista"></div>
        <p id="notasVacio" class="ayuda" hidden>Sin novedades anotadas.</p>
        </div>

        <div class="detalle-historial">
        <h3 class="subtitulo">Historial</h3>
        <ul class="lista" id="listaMovimientos"></ul>
        <p id="movVacio" class="ayuda" hidden>Sin movimientos todavía.</p>
        </div>

        <div class="modal-acciones">
          <button type="button" class="btn btn-suave" id="btnEditarCliente">${icono("editar")} Editar datos</button>
          ${admin ? `<button type="button" class="btn btn-borrar" id="btnEliminarCliente">${icono("borrar")} Eliminar cliente</button>` : ""}
        </div>
      </div>
    </div>`;

  // --- Referencias ---
  const cTotal = $("cTotal");
  const cDeudores = $("cDeudores");
  const cClientes = $("cClientes");
  const buscador = $("buscador");
  const filtroChips = $("filtroChips");
  const ordenSel = $("orden");
  const listaClientes = $("listaClientes");
  const listaVacia = $("listaVacia");

  const modalCliente = crearModal($("modalCliente"));
  const modalClienteTitulo = $("modalClienteTitulo");
  const formCliente = $("formCliente");
  const clNombre = $("clNombre");
  const clTelefono = $("clTelefono");
  const clNotas = $("clNotas");
  const clMsg = $("clMsg");
  const btnClienteGuardar = $("btnClienteGuardar");

  const modalDetalle = crearModal($("modalDetalle"), { alCerrar: () => { clienteActualId = null; } });
  const detAvatar = $("detAvatar");
  const detNombre = $("detNombre");
  const detContacto = $("detContacto");
  const detSaldoBox = $("detSaldoBox");
  const detSaldo = $("detSaldo");
  const detMini = $("detMini");
  const actFiar = $("actFiar");
  const actPago = $("actPago");
  const actSaldar = $("actSaldar");
  const actWa = $("actWa");
  const movForm = $("movForm");
  const movFormTitulo = $("movFormTitulo");
  const movMonto = $("movMonto");
  const movFecha = $("movFecha");
  const movDetalle = $("movDetalle");
  const movMsg = $("movMsg");
  const btnMovGuardar = $("btnMovGuardar");
  const btnMovCancelar = $("btnMovCancelar");
  const listaMovimientos = $("listaMovimientos");
  const movVacio = $("movVacio");
  const notaTexto = $("notaTexto");
  const btnNota = $("btnNota");
  const listaNotas = $("listaNotas");
  const notasVacio = $("notasVacio");
  const btnEditarCliente = $("btnEditarCliente");
  const btnEliminarCliente = $("btnEliminarCliente");

  let clientes = [];
  let movimientos = [];
  let notas = [];
  let stats = {};            // id -> { saldo, totalCargo, totalPago, ultima, cant }
  let clienteActualId = null;
  let editandoClienteId = null;
  let filtro = "todos";
  let tipoMov = "cargo";

  function calcularStats() {
    stats = {};
    clientes.forEach((c) => { stats[c.id] = { saldo: 0, totalCargo: 0, totalPago: 0, ultima: 0, cant: 0 }; });
    movimientos.forEach((m) => {
      const s = stats[m.cliente_id] || (stats[m.cliente_id] = { saldo: 0, totalCargo: 0, totalPago: 0, ultima: 0, cant: 0 });
      const monto = Number(m.monto) || 0;
      if (m.tipo === "pago") { s.saldo -= monto; s.totalPago += monto; }
      else { s.saldo += monto; s.totalCargo += monto; }
      s.cant++;
      const ms = msAt(m);
      if (ms > s.ultima) s.ultima = ms;
    });
  }

  // ================= LISTA DE CLIENTES =================
  function render() {
    cClientes.textContent = clientes.length;
    let total = 0, deudores = 0;
    clientes.forEach((c) => {
      const s = (stats[c.id] || {}).saldo || 0;
      if (s > 0.001) { total += s; deudores++; }
    });
    cTotal.textContent = formatearMoneda(total);
    cDeudores.textContent = deudores;

    const t = buscador.value.trim().toLowerCase();
    let items = clientes.filter((c) => {
      const s = (stats[c.id] || {}).saldo || 0;
      if (filtro === "deben" && !(s > 0.001)) return false;
      if (filtro === "aldia" && s > 0.001) return false;
      if (t && !([c.nombre, c.telefono].filter(Boolean).join(" ").toLowerCase().includes(t))) return false;
      return true;
    });

    const orden = ordenSel.value;
    items.sort((a, b) => {
      const sa = (stats[a.id] || {}), sb = (stats[b.id] || {});
      if (orden === "nombre") return (a.nombre || "").localeCompare(b.nombre || "");
      if (orden === "reciente") return (sb.ultima || 0) - (sa.ultima || 0);
      return (sb.saldo || 0) - (sa.saldo || 0); // más deuda primero
    });

    listaVacia.hidden = items.length > 0;
    listaVacia.textContent = clientes.length
      ? "Ningún cliente coincide con la búsqueda."
      : "Todavía no hay clientes. Tocá “Nuevo cliente” para empezar.";
    listaClientes.innerHTML = items.map((c) => {
      const s = stats[c.id] || { saldo: 0, ultima: 0 };
      const debe = s.saldo > 0.001;
      const ultima = s.ultima ? "Último: " + new Date(s.ultima).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "Sin movimientos";
      const pend = notasPendientesDe(c.id);
      return `
        <li><button type="button" class="fila cliente-card" data-cliente="${escaparHTML(c.id)}">
          <span class="cliente-avatar" style="background:${colorAvatar(c.nombre)}">${escaparHTML(inicial(c.nombre))}</span>
          <span class="fila-texto">
            <strong>${escaparHTML(c.nombre)}</strong>
            <span>${ultima}</span>
            ${pend ? `<span class="estado estado-nota">${pend === 1 ? "1 anotación" : `${pend} anotaciones`}</span>` : ""}
          </span>
          <span class="fila-numero"><strong class="cifra ${debe ? "debe" : "al-dia"}">${debe ? formatearMoneda(s.saldo) : "Al día"}</strong></span>
        </button></li>`;
    }).join("");
  }
  listaClientes.addEventListener("click", (e) => {
    const id = e.target.closest("[data-cliente]")?.dataset.cliente;
    if (id) abrirDetalle(id);
  });

  buscador.addEventListener("input", render);
  ordenSel.addEventListener("change", render);
  filtroChips.querySelectorAll("[data-filtro]").forEach((b) => {
    b.addEventListener("click", () => {
      filtro = b.dataset.filtro;
      filtroChips.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      render();
    });
  });

  // ================= NUEVO / EDITAR CLIENTE =================
  function abrirNuevoCliente() {
    editandoClienteId = null;
    modalClienteTitulo.textContent = "Nuevo cliente";
    formCliente.reset();
    clMsg.textContent = ""; clMsg.className = "message";
    modalCliente.abrir();
    setTimeout(() => clNombre.focus(), 50);
  }
  function abrirEditarCliente(c) {
    editandoClienteId = c.id;
    modalClienteTitulo.textContent = "Editar cliente";
    clNombre.value = c.nombre || "";
    clTelefono.value = c.telefono || "";
    clNotas.value = c.notas || "";
    clMsg.textContent = ""; clMsg.className = "message";
    modalCliente.abrir();
  }
  $("btnNuevoCliente").addEventListener("click", abrirNuevoCliente);

  formCliente.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!clNombre.value.trim()) {
      clMsg.textContent = "Escribí el nombre del cliente.";
      clMsg.className = "message message-error";
      return;
    }
    btnClienteGuardar.disabled = true;
    btnClienteGuardar.textContent = "Guardando...";
    try {
      if (editandoClienteId) {
        await actualizarCliente(editandoClienteId, {
          nombre: clNombre.value.trim(), telefono: clTelefono.value.trim(), notas: clNotas.value.trim(),
        });
      } else {
        await agregarCliente({ nombre: clNombre.value, telefono: clTelefono.value, notas: clNotas.value, uid: user.id });
      }
      const reabrir = editandoClienteId;
      modalCliente.cerrar();
      avisar(reabrir ? "Cliente actualizado." : "Cliente agregado.");
      await cargar();
      if (reabrir) abrirDetalle(reabrir);
    } catch (err) {
      clMsg.textContent = textoError(err);
      clMsg.className = "message message-error";
    } finally {
      btnClienteGuardar.disabled = false;
      btnClienteGuardar.textContent = "Guardar";
    }
  });

  // ================= DETALLE =================
  function abrirDetalle(clienteId) {
    clienteActualId = clienteId;
    const c = clientes.find((x) => x.id === clienteId);
    if (!c) return;
    detAvatar.textContent = inicial(c.nombre);
    detAvatar.style.background = colorAvatar(c.nombre);
    detNombre.textContent = c.nombre;
    detContacto.textContent = [c.telefono, c.notas].filter(Boolean).join(" · ") || "Sin teléfono";
    ocultarMovForm();
    renderDetalle();
    renderPizarra();
    modalDetalle.abrir();
  }
  function renderDetalle() {
    const s = stats[clienteActualId] || { saldo: 0, totalCargo: 0, totalPago: 0 };
    const debe = s.saldo > 0.001;
    detSaldo.textContent = debe ? formatearMoneda(s.saldo) : "Al día";
    detSaldoBox.className = `cuenta-saldo ${debe ? "debe" : "al-dia"}`;
    detMini.textContent = `Fiado: ${formatearMoneda(s.totalCargo)} · Pagado: ${formatearMoneda(s.totalPago)}`;

    // Acciones: Saldar y WhatsApp según corresponda.
    const c = clientes.find((x) => x.id === clienteActualId) || {};
    actSaldar.style.display = debe ? "" : "none";
    actWa.style.display = c.telefono ? "" : "none";

    // Historial con saldo corriente.
    const movsAsc = movimientos
      .filter((m) => m.cliente_id === clienteActualId)
      .sort((a, b) => (a.fecha === b.fecha ? msAt(a) - msAt(b) : (a.fecha < b.fecha ? -1 : 1)));
    let bal = 0;
    const conBal = movsAsc.map((m) => {
      bal += (m.tipo === "pago" ? -1 : 1) * (Number(m.monto) || 0);
      return { m, bal };
    });
    conBal.reverse();

    movVacio.hidden = conBal.length > 0;
    listaMovimientos.innerHTML = conBal.map(({ m, bal }) => {
      const esPago = m.tipo === "pago";
      return `
        <li class="fila">
          <div class="fila-texto">
            <strong>${esPago ? "Pago" : "Fiado"}${m.detalle ? " · " + escaparHTML(m.detalle) : ""}</strong>
            <span>${m.fecha ? fechaLegible(m.fecha) + " · " : ""}Saldo ${formatearMoneda(bal)}</span>
          </div>
          <div class="fila-numero"><strong class="cifra ${esPago ? "al-dia" : "debe"}">${esPago ? "−" : "+"} ${formatearMoneda(m.monto)}</strong></div>
          ${admin ? `<button type="button" class="btn-icono" data-delmov="${escaparHTML(m.id)}" aria-label="Borrar movimiento">${icono("borrar")}</button>` : ""}
        </li>`;
    }).join("");
  }
  listaMovimientos.addEventListener("click", async (e) => {
    const id = e.target.closest("[data-delmov]")?.dataset.delmov;
    if (!id || !await preguntar("¿Borrar este movimiento?", { aceptar: "Borrar", peligro: true })) return;
    await hacer(() => eliminarMovimiento(id));
  });

  // Hace un cambio, vuelve a traer los datos y avisa si algo falló.
  async function hacer(cambio) {
    try {
      await cambio();
      await cargar();
      if (clienteActualId) { renderDetalle(); renderPizarra(); }
      return true;
    } catch (err) {
      avisar(textoError(err), "error");
      return false;
    }
  }

  // --- Pizarra de novedades ---
  function renderPizarra() {
    const items = notas
      .filter((n) => n.cliente_id === clienteActualId)
      .sort((a, b) => (a.hecho === b.hecho ? msAt(b) - msAt(a) : (a.hecho ? 1 : -1)));
    notasVacio.hidden = items.length > 0;
    listaNotas.innerHTML = items.map((n) => `
      <div class="nota ${n.hecho ? "hecha" : ""}">
        <button type="button" class="btn-icono" data-toggle="${escaparHTML(n.id)}" aria-label="${n.hecho ? "Marcar como pendiente" : "Marcar como resuelto"}">${icono(n.hecho ? "casillaOk" : "casilla")}</button>
        <span>${escaparHTML(n.texto)}</span>
        <button type="button" class="btn-icono" data-delnota="${escaparHTML(n.id)}" aria-label="Borrar anotación">${icono("borrar")}</button>
      </div>`).join("");
  }
  listaNotas.addEventListener("click", (e) => {
    const { toggle, delnota } = e.target.closest("button")?.dataset || {};
    const n = notas.find((x) => x.id === toggle);
    if (n) hacer(() => actualizarNota(n.id, { hecho: !n.hecho }));
    if (delnota) hacer(() => eliminarNota(delnota));
  });

  async function guardarNota() {
    const texto = notaTexto.value.trim();
    if (!texto) { notaTexto.focus(); return; }
    btnNota.disabled = true;
    const ok = await hacer(() => agregarNota({ cliente_id: clienteActualId, texto, uid: user.id }));
    btnNota.disabled = false;
    if (ok) notaTexto.value = "";
    notaTexto.focus();
  }
  btnNota.addEventListener("click", guardarNota);
  notaTexto.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); guardarNota(); }
  });

  // --- Acciones rápidas ---
  function mostrarMovForm(tipo) {
    tipoMov = tipo;
    movForm.hidden = false;
    movFormTitulo.textContent = tipo === "pago" ? "Registrar un pago" : "Anotar un fiado";
    btnMovGuardar.textContent = tipo === "pago" ? "Registrar pago" : "Anotar fiado";
    btnMovGuardar.className = "btn btn-grande " + (tipo === "pago" ? "btn-cobrar" : "btn-principal");
    movMonto.value = ""; movDetalle.value = ""; movFecha.value = hoyISO();
    movMsg.textContent = ""; movMsg.className = "message";
    movForm.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => movMonto.focus(), 60);
  }
  function ocultarMovForm() { movForm.hidden = true; }
  actFiar.addEventListener("click", () => mostrarMovForm("cargo"));
  actPago.addEventListener("click", () => mostrarMovForm("pago"));
  btnMovCancelar.addEventListener("click", ocultarMovForm);

  actWa.addEventListener("click", () => {
    const c = clientes.find((x) => x.id === clienteActualId);
    if (!c) return;
    const s = stats[clienteActualId] || { saldo: 0 };
    const texto = s.saldo > 0.001
      ? `Hola ${c.nombre}, te recuerdo que tenés una cuenta pendiente de ${formatearMoneda(s.saldo)} en El Periquete. ¡Gracias! 🙂`
      : `Hola ${c.nombre}, ¡tu cuenta en El Periquete está al día! Gracias. 🙂`;
    const link = waLink(c.telefono, texto);
    if (link) window.open(link, "_blank");
  });

  actSaldar.addEventListener("click", async () => {
    const s = stats[clienteActualId] || { saldo: 0 };
    if (!(s.saldo > 0.001)) return;
    const id = clienteActualId;
    const seguro = await preguntar(`¿Registrar el pago total de ${formatearMoneda(s.saldo)} y dejar la cuenta en cero?`, { aceptar: "Sí, saldar" });
    if (!seguro) return;
    const ok = await hacer(() => agregarMovimiento({
      cliente_id: id, tipo: "pago", monto: s.saldo, detalle: "Saldó la cuenta", fecha: hoyISO(), uid: user.id,
    }));
    if (ok) avisar("Cuenta saldada.");
  });

  btnMovGuardar.addEventListener("click", async () => {
    const monto = parsearMonto(movMonto.value);
    if (isNaN(monto) || monto <= 0) {
      movMsg.textContent = "Poné un monto mayor a 0.";
      movMsg.className = "message message-error";
      return;
    }
    btnMovGuardar.disabled = true;
    try {
      await agregarMovimiento({
        cliente_id: clienteActualId, tipo: tipoMov, monto,
        detalle: movDetalle.value, fecha: movFecha.value || hoyISO(), uid: user.id,
      });
      ocultarMovForm();
      await cargar();
      renderDetalle();
    } catch (err) {
      movMsg.textContent = textoError(err);
      movMsg.className = "message message-error";
    } finally {
      btnMovGuardar.disabled = false;
    }
  });

  btnEditarCliente.addEventListener("click", () => {
    const c = clientes.find((x) => x.id === clienteActualId);
    if (!c) return;
    modalDetalle.cerrar();
    abrirEditarCliente(c);
  });
  if (btnEliminarCliente) {
    btnEliminarCliente.addEventListener("click", async () => {
      const c = clientes.find((x) => x.id === clienteActualId);
      if (!c) return;
      const movs = movimientos.filter((m) => m.cliente_id === c.id);
      const seguro = await preguntar(
        `¿Eliminar a "${c.nombre}"${movs.length ? ` y sus ${movs.length} movimientos` : ""}?`,
        { aceptar: "Eliminar", peligro: true },
      );
      if (!seguro) return;
      const ok = await hacer(async () => {
        for (const m of movs) await eliminarMovimiento(m.id);
        await eliminarCliente(c.id);
        modalDetalle.cerrar();
      });
      if (ok) avisar("Cliente eliminado.");
    });
  }

  // ================= CARGA =================
  function notasPendientesDe(clienteId) {
    return notas.filter((n) => n.cliente_id === clienteId && !n.hecho).length;
  }

  // Si se tocó un cliente en el Inicio, se abre su cuenta apenas están los datos.
  let abrirAlLlegar = accion?.startsWith("cliente:") ? accion.slice(8) : null;

  function cargar(refrescar = true) {
    return datos("cuentas", listarCuentas, (todo) => {
      [clientes, movimientos, notas] = todo;
      calcularStats();
      render();
      if (abrirAlLlegar) {
        abrirDetalle(abrirAlLlegar);
        abrirAlLlegar = null;
      }
    }, refrescar);
  }
  return cargar(false);
}
