// =============================================================
//  CUENTAS CORRIENTES (fiado)
// -------------------------------------------------------------
//  - Lista de clientes con lo que deben, buscador y filtros.
//  - La cuenta de un cliente: saldo, Fiar, Cobrar, pizarra de
//    novedades e historial. Tocar un renglón del historial lo
//    corrige.
//  - En la PC la lista y la cuenta se ven juntas; en el celular
//    la cuenta ocupa la pantalla y se vuelve con "atrás".
//  Los saldos los suma la base (listarSaldos).
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { alVolver, crearModal, hayCapa } from "../nucleo/capa.js";
import { avisar, preguntar, textoError } from "../nucleo/avisos.js";
import {
  listarSaldos,
  agregarCliente,
  actualizarCliente,
  eliminarCliente,
  listarMovimientosDeCliente,
  agregarMovimiento,
  corregirMovimiento,
  eliminarMovimiento,
  listarNotasDeCliente,
  agregarNota,
  actualizarNota,
  eliminarNota,
} from "../services/cuentas.service.js";
import { conSaldo, efecto, estadoDeSaldo, normalizar, numeroWhatsApp, sumarImportes } from "../utils/cuentas.js";
import { formatearMoneda, montoEditable, hoyISO, fechaLegible } from "../utils/format.js";
import { escaparHTML } from "../utils/html.js";
import { enPC } from "../utils/pantalla.js";

const PALETA = ["#b00c0c", "#9a5200", "#0e6b80", "#6330b8", "#166b39", "#a01552", "#1f4fb8", "#5b4a42"];
const TANDA = 30; // movimientos que se traen por vez
const REFRESCO_MS = 30_000;

const inicial = (nombre) => (nombre || "?").trim().charAt(0).toUpperCase() || "?";
const colorAvatar = (nombre) => PALETA[[...(nombre || "")].reduce((h, ch) => h + ch.codePointAt(0), 0) % PALETA.length];

/** Día local ("2027-01-02") de una fecha con hora. */
const diaDe = (fechaHora) => {
  const d = new Date(fechaHora);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
/** "Hoy", "Ayer", "Hace 5 días" o la fecha. */
function cuando(iso) {
  const dias = Math.round((Date.parse(hoyISO()) - Date.parse(iso)) / 864e5);
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Ayer";
  return dias > 1 && dias <= 30 ? `Hace ${dias} días` : fechaLegible(iso);
}
/** El saldo en palabras, con la clase que le da color. */
function leerSaldo(saldo) {
  const estado = estadoDeSaldo(saldo);
  if (estado === "debe") return { clase: "debe", titulo: "Debe", monto: formatearMoneda(saldo) };
  if (estado === "favor") return { clase: "al-dia", titulo: "Tiene a favor", monto: formatearMoneda(-saldo) };
  return { clase: "al-dia", titulo: "Saldo", monto: "Al día" };
}
function quedaria(saldo) {
  const estado = estadoDeSaldo(saldo);
  if (estado === "debe") return `Queda debiendo <strong>${formatearMoneda(saldo)}</strong>.`;
  if (estado === "favor") return `Paga de más: le quedan <strong>${formatearMoneda(-saldo)}</strong> a favor.`;
  return "Queda <strong>al día</strong>.";
}

export function montar({ raiz, $, user, admin, datos, senal, accion }) {
  raiz.innerHTML = `
    <section class="numeros tres">
      <div class="numero vencido ancho"><span>Total a cobrar</span><strong class="cifra" id="cTotal">$ 0</strong></div>
      <div class="numero"><span>Deben</span><strong class="cifra" id="cDeudores">0</strong></div>
      <div class="numero"><span>Clientes</span><strong class="cifra" id="cClientes">0</strong></div>
    </section>

    <div class="cuentas">
      <div class="cuentas-lista">
        <div class="cuentas-buscar">
          <label class="buscador">${icono("buscar")}
            <input type="search" id="buscador" autocomplete="off" enterkeyhint="go" aria-label="Buscar cliente" placeholder="Buscar cliente" /></label>
          <button type="button" class="btn btn-principal" id="btnNuevoCliente">${icono("persona")} Nuevo</button>
        </div>
        <div class="cuentas-orden">
          <div class="chips" id="filtroChips">
            <button type="button" class="chip" aria-pressed="true" data-filtro="todos">Todos</button>
            <button type="button" class="chip" aria-pressed="false" data-filtro="debe">Deben</button>
            <button type="button" class="chip" aria-pressed="false" data-filtro="archivados" id="chipArchivados" hidden>Archivados</button>
          </div>
          <select id="orden" aria-label="Ordenar">
            <option value="deuda">Más deuda</option>
            <option value="nombre">Por nombre</option>
            <option value="reciente">Últimos usados</option>
          </select>
        </div>
        <ul class="lista" id="listaClientes"><li class="fila-espera"></li></ul>
        <div class="vacio" id="listaVacia" hidden>
          <p id="listaVaciaTexto"></p>
          <button type="button" class="btn btn-principal" id="btnAgregarBuscado" hidden></button>
        </div>
      </div>

      <section class="cuenta-panel" id="cuenta" aria-label="Cuenta del cliente">
        <p class="cuenta-nadie" id="cuentaNadie">${icono("cuentas")} Elegí un cliente de la lista para ver su cuenta, fiarle o cobrarle.</p>
        <div class="cuenta-dentro" id="cuentaDentro" hidden>
          <header class="cuenta-quien">
            <button type="button" class="btn-icono cuenta-volver" id="btnVolver" aria-label="Volver a la lista">${icono("flecha")}</button>
            <span class="cliente-avatar" id="detAvatar"></span>
            <div>
              <h2 id="detNombre"></h2>
              <p class="suave" id="detContacto"></p>
            </div>
          </header>

          <div class="cuenta-hacer">
            <div class="cuenta-saldo" id="detSaldoBox">
              <span id="detTitulo"></span>
              <strong class="cifra" id="detSaldo"></strong>
              <small id="detMini"></small>
            </div>
            <div class="cuenta-botones" id="cuentaBotones">
              <button type="button" class="btn btn-principal btn-grande" id="actFiar">${icono("fiar")} Fiar</button>
              <button type="button" class="btn btn-cobrar btn-grande" id="actPago">${icono("cobrar")} Cobrar</button>
            </div>

            <form class="mov-form" id="movForm" novalidate hidden>
              <h3 id="movTitulo"></h3>
              <div class="chips" id="movTipos" role="group" aria-label="Qué fue">
                <button type="button" class="chip" data-tipo="cargo">Fue fiado</button>
                <button type="button" class="chip" data-tipo="pago">Fue un pago</button>
              </div>
              <div class="campo">
                <label for="movMonto">¿Cuánto?</label>
                <div class="mov-monto">
                  <div class="money-input grande"><span class="money-symbol">$</span>
                    <input type="text" id="movMonto" inputmode="decimal" placeholder="0" autocomplete="off" aria-describedby="movQueda" /></div>
                  <button type="button" class="btn btn-suave" id="movSumar" aria-label="Sumar otro importe">${icono("mas")}</button>
                </div>
                <p class="mov-queda" id="movQueda" aria-live="polite"></p>
              </div>
              <div class="mov-pago" id="movPago">
                <button type="button" class="btn btn-suave" id="movTodo"></button>
                <div class="chips" id="movMedios" role="group" aria-label="Cómo pagó">
                  <button type="button" class="chip" data-medio="efectivo">Efectivo</button>
                  <button type="button" class="chip" data-medio="transferencia">Transferencia</button>
                </div>
              </div>
              <div class="mov-datos">
                <div class="campo"><label for="movDetalle" id="movDetalleTitulo"></label>
                  <input type="text" id="movDetalle" maxlength="120" autocomplete="off" /></div>
                <div class="campo"><label for="movFecha">Día</label><input type="date" id="movFecha" required /></div>
              </div>
              <div id="movMsg" class="message" role="alert"></div>
              <div class="modal-acciones">
                <button type="submit" class="btn btn-grande" id="btnMovGuardar"></button>
                <div class="mov-otros">
                  <button type="button" class="btn btn-suave" id="btnMovCancelar">Cancelar</button>
                  ${admin ? `<button type="button" class="btn btn-borrar" id="btnMovBorrar">${icono("borrar")} Borrar</button>` : ""}
                </div>
              </div>
            </form>

            <h3 class="subtitulo">Para acordarse</h3>
            <div class="pizarra-add">
              <input type="text" id="notaTexto" maxlength="140" autocomplete="off" aria-label="Nueva anotación" placeholder="Ej: debe 3 envases" />
              <button type="button" class="btn btn-suave" id="btnNota">${icono("pin")} Anotar</button>
            </div>
            <div id="listaNotas" class="pizarra-lista"></div>
          </div>

          <div class="cuenta-historial">
            <h3 class="subtitulo">Historial</h3>
            <p class="ayuda" id="movAyuda">Si te equivocaste, tocá el renglón y corregilo.</p>
            <ul class="lista" id="listaMovimientos"></ul>
            <button type="button" class="btn btn-suave" id="btnMas" hidden>Ver anteriores</button>
          </div>

          <footer class="cuenta-pie">
            <button type="button" class="btn btn-suave" id="actWa">${icono("mensaje")} WhatsApp</button>
            <button type="button" class="btn btn-suave" id="btnEditarCliente">${icono("editar")} Editar datos</button>
            <button type="button" class="btn btn-borrar" id="btnSacar"></button>
          </footer>
        </div>
      </section>
    </div>

    <div class="modal-overlay" id="modalCliente">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalClienteTitulo">
        <div class="modal-header">
          <h2 class="modal-titulo" id="modalClienteTitulo"></h2>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        <form id="formCliente" novalidate>
          <div class="campo">
            <label for="clNombre">Nombre y apellido</label>
            <input type="text" id="clNombre" maxlength="80" autocomplete="off" autocapitalize="words" placeholder="Ej: María González" />
          </div>
          <div class="campo">
            <label for="clTelefono">Teléfono <span class="opcional">(opcional, con característica)</span></label>
            <input type="text" id="clTelefono" maxlength="40" inputmode="tel" autocomplete="off" placeholder="Ej: 2356 400000" />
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
    </div>`;

  const buscador = $("buscador");
  const orden = $("orden");
  const listaClientes = $("listaClientes");
  const panel = $("cuenta");
  const movForm = $("movForm");
  const movMonto = $("movMonto");
  const movFecha = $("movFecha");
  const movDetalle = $("movDetalle");
  const btnMovGuardar = $("btnMovGuardar");
  const modalCliente = crearModal($("modalCliente"), {
    alCerrar: () => document.body.classList.toggle("con-capa", Boolean(soltarAtras)),
  });

  let cuentas = [];
  let filtro = "todos";
  let elegido = null; // id del cliente abierto
  let movimientos = [];
  let notas = [];
  let mov = null; // lo que se está anotando o corrigiendo: { id, tipo, medio, original }
  let cliente = null; // lo que se está dando de alta o editando: { id, nuevo }
  let soltarAtras = null;
  let cargadoEn = 0;

  const cuentaDe = (id) => cuentas.find((c) => c.id === id);
  const mensaje = (el, texto) => {
    el.textContent = texto;
    el.className = texto ? "message message-error" : "message";
  };
  const marcar = (grupo, dato, valor) => grupo.querySelectorAll(".chip").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset[dato] === valor));
  });

  // ================= LISTA =================
  function visibles() {
    const t = normalizar(buscador.value);
    const digitos = t.replace(/\D/g, "");
    const items = cuentas.filter((c) => {
      if (c.archivado !== (filtro === "archivados")) return false;
      if (filtro === "debe" && estadoDeSaldo(c.saldo) !== "debe") return false;
      return !t || normalizar(c.nombre).includes(t)
        || (digitos.length > 2 && (c.telefono || "").replace(/\D/g, "").includes(digitos));
    });
    const porNombre = (a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es");
    return items.sort((a, b) => {
      if (orden.value === "deuda") return b.saldo - a.saldo || porNombre(a, b);
      if (orden.value === "reciente") {
        return (Date.parse(b.ultimo_movimiento) || 0) - (Date.parse(a.ultimo_movimiento) || 0) || porNombre(a, b);
      }
      return porNombre(a, b);
    });
  }

  function dibujarLista() {
    const activos = cuentas.filter((c) => !c.archivado);
    const deudores = activos.filter((c) => estadoDeSaldo(c.saldo) === "debe");
    $("cClientes").textContent = activos.length;
    $("cDeudores").textContent = deudores.length;
    $("cTotal").textContent = formatearMoneda(deudores.reduce((s, c) => s + c.saldo, 0));
    $("chipArchivados").hidden = activos.length === cuentas.length;

    const items = visibles();
    listaClientes.innerHTML = items.map((c) => {
      const s = leerSaldo(c.saldo);
      return `
        <li><button type="button" class="fila" data-cliente="${escaparHTML(c.id)}"${c.id === elegido ? ' aria-current="true"' : ""}>
          <span class="cliente-avatar" style="background:${colorAvatar(c.nombre)}">${escaparHTML(inicial(c.nombre))}</span>
          <span class="fila-texto">
            <strong>${escaparHTML(c.nombre)}</strong>
            <span>${c.ultimo_movimiento ? cuando(diaDe(c.ultimo_movimiento)) : "Sin movimientos"}</span>
            ${c.anotaciones ? `<span class="estado estado-nota">${c.anotaciones === 1 ? "1 anotación" : `${c.anotaciones} anotaciones`}</span>` : ""}
          </span>
          <span class="fila-numero"><strong class="cifra ${s.clase}">${s.monto}</strong>${estadoDeSaldo(c.saldo) === "favor" ? "<span>a favor</span>" : ""}</span>
        </button></li>`;
    }).join("");

    const buscado = buscador.value.trim();
    $("listaVacia").hidden = items.length > 0;
    $("listaVaciaTexto").textContent = buscado ? `No hay ningún cliente “${buscado}”${filtro === "todos" ? "" : " en este grupo"}.`
      : !cuentas.length ? "Todavía no hay clientes. Tocá “Nuevo” para empezar."
      : filtro === "debe" ? "Nadie debe nada." : "No hay clientes en este grupo.";
    const agregar = $("btnAgregarBuscado");
    agregar.hidden = !buscado || filtro !== "todos";
    agregar.textContent = `Agregar a ${buscado}`;
  }

  listaClientes.addEventListener("click", (e) => {
    const id = e.target.closest("[data-cliente]")?.dataset.cliente;
    if (id) abrirCuenta(id);
  });
  buscador.addEventListener("input", dibujarLista);
  buscador.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !buscador.value.trim()) return;
    e.preventDefault();
    const [primero] = visibles();
    if (!primero) return;
    buscador.blur();
    abrirCuenta(primero.id);
  });
  orden.addEventListener("change", dibujarLista);
  const filtrar = (cual) => {
    filtro = cual;
    marcar($("filtroChips"), "filtro", filtro);
    dibujarLista();
  };
  $("filtroChips").addEventListener("click", (e) => {
    if (e.target.dataset.filtro) filtrar(e.target.dataset.filtro);
  });

  // ================= CLIENTE: ALTA Y EDICIÓN =================
  function abrirFormCliente(c, nombre = "") {
    cliente = c ? { id: c.id, nuevo: false } : { id: crypto.randomUUID(), nuevo: true };
    $("modalClienteTitulo").textContent = c ? "Editar datos" : "Nuevo cliente";
    $("clNombre").value = c?.nombre || nombre;
    $("clTelefono").value = c?.telefono || "";
    $("clNotas").value = c?.notas || "";
    mensaje($("clMsg"), "");
    modalCliente.abrir();
    if (!c) setTimeout(() => $("clNombre").focus(), 50);
  }
  $("btnNuevoCliente").addEventListener("click", () => abrirFormCliente(null));
  $("btnAgregarBuscado").addEventListener("click", () => abrirFormCliente(null, buscador.value.trim()));
  $("btnEditarCliente").addEventListener("click", () => abrirFormCliente(cuentaDe(elegido)));

  $("formCliente").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("btnClienteGuardar");
    const { id, nuevo } = cliente;
    const campos = { nombre: $("clNombre").value.trim(), telefono: $("clTelefono").value.trim(), notas: $("clNotas").value.trim() };
    if (!campos.nombre) return mensaje($("clMsg"), "Escribí el nombre del cliente.");

    const repetido = cuentas.find((c) => c.id !== id && normalizar(c.nombre) === normalizar(campos.nombre));
    if (repetido && !await preguntar(
      `Ya hay una cuenta a nombre de ${repetido.nombre}${repetido.archivado ? ", archivada" : ""}. ¿Querés otra igual?`,
      { aceptar: "Sí, otra", cancelar: "No" },
    )) return;

    btn.disabled = true;
    btn.textContent = "Guardando...";
    try {
      if (nuevo) await agregarCliente({ id, ...campos, uid: user.id });
      else await actualizarCliente(id, campos);
      modalCliente.cerrar();
      if (nuevo) {
        buscador.value = "";
        filtrar("todos");
      }
      await traerSaldos();
      if (nuevo) {
        // Se agrega un cliente porque se está por llevar algo.
        await abrirCuenta(id);
        if (elegido === id) abrirMov("cargo");
      } else {
        avisar("Datos guardados.");
        dibujarCuenta();
      }
    } catch (err) {
      mensaje($("clMsg"), textoError(err));
    } finally {
      btn.disabled = false;
      btn.textContent = "Guardar";
    }
  });

  // ================= LA CUENTA =================
  async function abrirCuenta(id) {
    if (!cuentaDe(id)) return;
    cerrarMov();
    elegido = id;
    movimientos = [];
    notas = [];
    $("notaTexto").value = "";
    $("cuentaNadie").hidden = true;
    $("cuentaDentro").hidden = false;
    panel.classList.add("abierta");
    panel.scrollTop = 0;
    if (!enPC() && !soltarAtras) {
      document.body.classList.add("con-capa");
      soltarAtras = alVolver(volver);
    }
    dibujarLista();
    dibujarCuenta();
    listaMovimientos.innerHTML = '<li class="fila-espera"></li>';
    await traerCuenta();
  }

  function cerrarCuenta() {
    soltarAtras?.();
    soltarAtras = null;
    document.body.classList.remove("con-capa");
    panel.classList.remove("abierta");
    cerrarMov();
    elegido = null;
    $("cuentaNadie").hidden = false;
    $("cuentaDentro").hidden = true;
    dibujarLista();
  }
  // "Atrás" del celular: primero cierra lo que se estaba anotando.
  function volver() {
    soltarAtras?.();
    soltarAtras = null;
    if (!mov) return cerrarCuenta();
    cerrarMov();
    soltarAtras = alVolver(volver);
  }
  $("btnVolver").addEventListener("click", cerrarCuenta);
  senal.addEventListener("abort", () => {
    soltarAtras?.();
    document.body.classList.remove("con-capa");
  });
  // Si la ventana cambia de tamaño, la cuenta pasa de un modo al otro.
  window.addEventListener("resize", () => {
    if (!elegido || enPC() === !soltarAtras) return;
    soltarAtras?.();
    soltarAtras = enPC() ? null : alVolver(volver);
    document.body.classList.toggle("con-capa", !enPC());
  }, { signal: senal });

  const listaMovimientos = $("listaMovimientos");

  function dibujarCuenta() {
    const c = cuentaDe(elegido);
    if (!c) return;
    const s = leerSaldo(c.saldo);
    $("detAvatar").textContent = inicial(c.nombre);
    $("detAvatar").style.background = colorAvatar(c.nombre);
    $("detNombre").textContent = c.nombre;
    $("detContacto").textContent = [c.archivado && "Archivado", c.telefono, c.notas].filter(Boolean).join(" · ");
    $("detTitulo").textContent = s.titulo;
    $("detSaldo").textContent = s.monto;
    $("detSaldoBox").className = `cuenta-saldo ${s.clase}`;
    $("detMini").textContent = c.ultimo_pago ? `Último pago: ${cuando(c.ultimo_pago).toLowerCase()}`
      : c.movimientos ? "Todavía no hizo ningún pago" : "Sin movimientos";
    $("actWa").hidden = !c.telefono;
    const sacar = $("btnSacar");
    sacar.hidden = !c.archivado && !c.movimientos && !admin;
    sacar.innerHTML = c.archivado ? "Volver a ponerlo en la lista" : c.movimientos ? "Archivar cliente" : `${icono("borrar")} Eliminar cliente`;
  }

  function dibujarHistorial() {
    const c = cuentaDe(elegido);
    if (!c) return;
    $("movAyuda").textContent = movimientos.length ? "Si te equivocaste, tocá el renglón y corregilo." : "Todavía no hay nada anotado.";
    listaMovimientos.innerHTML = conSaldo(movimientos, c.saldo).map((m) => {
      const pago = m.tipo === "pago";
      const s = leerSaldo(m.saldo);
      const quedo = { debe: `quedó en ${s.monto}`, favor: `${s.monto} a favor`, aldia: "quedó al día" }[estadoDeSaldo(m.saldo)];
      const hora = diaDe(m.fecha_creacion) === m.fecha
        ? ` ${new Date(m.fecha_creacion).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}` : "";
      const corregido = !m.corregido_en ? "" : m.monto_original != null && m.monto_original !== m.monto
        ? `Corregido: antes ${formatearMoneda(m.monto_original)}` : "Corregido";
      return `
        <li><button type="button" class="fila" data-mov="${escaparHTML(m.id)}"${m.id === mov?.id ? ' aria-current="true"' : ""}>
          <span class="fila-texto">
            <strong>${pago ? "Pago" : "Fiado"}${m.medio === "transferencia" ? " por transferencia" : ""}${m.detalle ? ` · ${escaparHTML(m.detalle)}` : ""}</strong>
            <span>${m.fecha ? cuando(m.fecha) : ""}${hora}</span>
            ${corregido ? `<span>${corregido}</span>` : ""}
          </span>
          <span class="fila-numero"><strong class="cifra ${pago ? "al-dia" : "debe"}">${pago ? "−" : "+"} ${formatearMoneda(m.monto)}</strong>
            <span>${quedo}</span></span>
        </button></li>`;
    }).join("");
    $("btnMas").hidden = movimientos.length >= c.movimientos;
  }
  listaMovimientos.addEventListener("click", (e) => {
    const m = movimientos.find((x) => x.id === e.target.closest("[data-mov]")?.dataset.mov);
    if (m) abrirMov(m.tipo === "pago" ? "pago" : "cargo", m);
  });
  $("btnMas").addEventListener("click", async (e) => {
    e.target.disabled = true;
    await traerCuenta(movimientos.length + TANDA);
    e.target.disabled = false;
  });

  // Hace un cambio, vuelve a traer los datos y avisa si algo falló.
  async function hacer(cambio) {
    try {
      await cambio();
    } catch (err) {
      avisar(textoError(err), "error");
      return false;
    }
    await traerTodo();
    return true;
  }

  // ================= FIAR, COBRAR Y CORREGIR =================
  function abrirMov(tipo, original = null) {
    mov = { id: original?.id ?? crypto.randomUUID(), tipo, medio: original?.medio || "efectivo", original };
    movMonto.value = original ? montoEditable(original.monto) : "";
    movDetalle.value = original?.detalle || "";
    movFecha.max = hoyISO();
    movFecha.value = original?.fecha || hoyISO();
    mensaje($("movMsg"), "");
    $("movTipos").hidden = !original;
    if ($("btnMovBorrar")) $("btnMovBorrar").hidden = !original;
    $("cuentaBotones").hidden = true;
    movForm.hidden = false;
    dibujarMov();
    if (original) dibujarHistorial();
    movForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
    movMonto.focus({ preventScroll: true });
    if (original) movMonto.select();
  }
  function cerrarMov() {
    const corregia = mov?.original;
    mov = null;
    movForm.hidden = true;
    $("cuentaBotones").hidden = false;
    if (corregia) dibujarHistorial();
  }

  /** Cuánto debía sin contar lo que se está corrigiendo. */
  const saldoSinEsto = () => (cuentaDe(elegido)?.saldo || 0) - (mov.original ? efecto(mov.original) : 0);

  function dibujarMov() {
    const pago = mov.tipo === "pago";
    const nombre = cuentaDe(elegido)?.nombre || "";
    $("movTitulo").textContent = mov.original ? "Corregir" : pago ? `Cobrarle a ${nombre}` : `Fiarle a ${nombre}`;
    marcar($("movTipos"), "tipo", mov.tipo);
    marcar($("movMedios"), "medio", mov.medio);
    $("movPago").hidden = !pago;
    $("movDetalleTitulo").innerHTML = `${pago ? "Nota" : "¿Qué llevó?"} <span class="opcional">(opcional)</span>`;
    movDetalle.placeholder = pago ? "" : "Ej: pan, gaseosa";
    btnMovGuardar.textContent = mov.original ? "Guardar corrección" : pago ? "Anotar pago" : "Anotar fiado";
    btnMovGuardar.className = `btn btn-grande ${pago ? "btn-cobrar" : "btn-principal"}`;

    const antes = saldoSinEsto();
    $("movTodo").hidden = estadoDeSaldo(antes) !== "debe";
    $("movTodo").textContent = `Paga todo: ${formatearMoneda(antes)}`;
    const monto = sumarImportes(movMonto.value);
    $("movQueda").innerHTML = !(monto > 0) ? ""
      : `${/\+/.test(movMonto.value) ? `Son <strong>${formatearMoneda(monto)}</strong>. ` : ""}${quedaria(antes + efecto({ tipo: mov.tipo, monto }))}`;
  }

  $("actFiar").addEventListener("click", () => abrirMov("cargo"));
  $("actPago").addEventListener("click", () => abrirMov("pago"));
  $("btnMovCancelar").addEventListener("click", cerrarMov);
  movForm.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && enPC()) cerrarMov();
  });
  movMonto.addEventListener("input", dibujarMov);
  // El teclado numérico del celular no tiene "+".
  $("movSumar").addEventListener("click", () => {
    const escrito = movMonto.value.trim();
    if (escrito && !escrito.endsWith("+")) movMonto.value = `${escrito} + `;
    movMonto.focus();
    movMonto.setSelectionRange(movMonto.value.length, movMonto.value.length);
  });
  $("movTodo").addEventListener("click", () => {
    movMonto.value = montoEditable(Math.round(saldoSinEsto() * 100) / 100);
    dibujarMov();
  });
  $("movTipos").addEventListener("click", (e) => {
    if (e.target.dataset.tipo) { mov.tipo = e.target.dataset.tipo; dibujarMov(); }
  });
  $("movMedios").addEventListener("click", (e) => {
    if (e.target.dataset.medio) { mov.medio = e.target.dataset.medio; dibujarMov(); }
  });

  movForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (btnMovGuardar.disabled) return;
    const monto = sumarImportes(movMonto.value);
    if (!(monto > 0)) {
      mensaje($("movMsg"), movMonto.value.trim() ? "No entiendo ese importe. Escribilo así: 1500 o 1500,50." : "Escribí cuánto es.");
      return movMonto.focus();
    }
    if (!movFecha.value || movFecha.value > hoyISO()) return mensaje($("movMsg"), "Elegí el día. No puede ser uno que todavía no llegó.");

    const { id, tipo, original } = mov;
    const pago = tipo === "pago";
    const campos = { tipo, monto, detalle: movDetalle.value.trim(), fecha: movFecha.value, medio: pago ? mov.medio : null };
    mensaje($("movMsg"), "");
    btnMovGuardar.disabled = true;
    btnMovGuardar.textContent = "Guardando...";
    try {
      if (original) await corregirMovimiento(id, campos);
      else await agregarMovimiento({ id, cliente_id: elegido, ...campos, uid: user.id });
    } catch (err) {
      // Queda todo escrito: se puede volver a tocar sin que se anote dos veces.
      if (mov?.id === id) {
        dibujarMov();
        mensaje($("movMsg"), textoError(err));
      } else avisar(textoError(err), "error");
      return;
    } finally {
      btnMovGuardar.disabled = false;
    }
    if (mov?.id === id) cerrarMov();
    await traerTodo();
    avisar(original ? "Corregido." : `${pago ? "Pago" : "Fiado"} de ${formatearMoneda(monto)} anotado.`);
  });

  $("btnMovBorrar")?.addEventListener("click", async () => {
    const { id, original } = mov;
    const seguro = await preguntar(
      `¿Borrar ${original.tipo === "pago" ? "el pago" : "el fiado"} de ${formatearMoneda(original.monto)}? No se puede deshacer.`,
      { aceptar: "Borrar", peligro: true },
    );
    if (!seguro) return;
    if (await hacer(() => eliminarMovimiento(id))) {
      if (mov?.id === id) cerrarMov();
      avisar("Borrado.");
    }
  });

  // ================= PIZARRA =================
  function dibujarNotas() {
    const items = [...notas].sort((a, b) => Number(a.hecho) - Number(b.hecho));
    $("listaNotas").innerHTML = items.map((n) => `
      <div class="nota ${n.hecho ? "hecha" : ""}">
        <button type="button" class="btn-icono" data-toggle="${escaparHTML(n.id)}" aria-label="${n.hecho ? "Marcar como pendiente" : "Marcar como resuelto"}">${icono(n.hecho ? "casillaOk" : "casilla")}</button>
        <span>${escaparHTML(n.texto)}</span>
        <button type="button" class="btn-icono" data-delnota="${escaparHTML(n.id)}" aria-label="Borrar anotación">${icono("borrar")}</button>
      </div>`).join("");
  }
  $("listaNotas").addEventListener("click", (e) => {
    const { toggle, delnota } = e.target.closest("button")?.dataset || {};
    const n = notas.find((x) => x.id === toggle);
    if (n) hacer(() => actualizarNota(n.id, { hecho: !n.hecho }));
    if (delnota) hacer(() => eliminarNota(delnota));
  });
  async function guardarNota() {
    const campo = $("notaTexto");
    const texto = campo.value.trim();
    if (!texto || $("btnNota").disabled) return campo.focus();
    $("btnNota").disabled = true;
    const ok = await hacer(() => agregarNota({ cliente_id: elegido, texto, uid: user.id }));
    $("btnNota").disabled = false;
    if (ok) campo.value = "";
  }
  $("btnNota").addEventListener("click", guardarNota);
  $("notaTexto").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); guardarNota(); }
  });

  // ================= WHATSAPP, ARCHIVAR Y ELIMINAR =================
  // Abre el chat con el mensaje escrito: enviarlo es decisión de quien atiende.
  $("actWa").addEventListener("click", () => {
    const c = cuentaDe(elegido);
    const numero = numeroWhatsApp(c.telefono);
    if (!numero) return avisar("Al teléfono le falta la característica. Corregilo en “Editar datos”.", "error");
    const s = leerSaldo(c.saldo);
    const texto = s.clase === "debe"
      ? `Hola ${c.nombre}, te paso tu cuenta en El Periquete: ${s.monto}. ¡Gracias!`
      : `Hola ${c.nombre}, tu cuenta en El Periquete está al día${s.monto === "Al día" ? "" : ` y tenés ${s.monto} a favor`}. ¡Gracias!`;
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  });

  // Con historial se archiva, no se borra: los pagos ya contados no desaparecen.
  $("btnSacar").addEventListener("click", async () => {
    const c = cuentaDe(elegido);
    if (c.archivado) {
      if (await hacer(() => actualizarCliente(c.id, { archivado: false }))) {
        filtrar("todos");
        avisar(`${c.nombre} volvió a la lista.`);
      }
      return;
    }
    const debe = estadoDeSaldo(c.saldo) === "debe";
    const pregunta = !c.movimientos ? `¿Eliminar a ${c.nombre}? No tiene nada anotado.`
      : `¿Archivar a ${c.nombre}? Sale de la lista${debe ? ` y sus ${formatearMoneda(c.saldo)} dejan de contar en el total a cobrar` : ""}. El historial queda guardado en “Archivados”.`;
    if (!await preguntar(pregunta, { aceptar: c.movimientos ? "Archivar" : "Eliminar", peligro: true })) return;
    const ok = await hacer(async () => {
      if (c.movimientos) return actualizarCliente(c.id, { archivado: true });
      for (const n of notas) await eliminarNota(n.id);
      return eliminarCliente(c.id);
    });
    if (!ok) return;
    cerrarCuenta();
    avisar(c.movimientos ? "Cliente archivado." : "Cliente eliminado.");
  });

  // ================= CARGA =================
  let abrirAlLlegar = accion?.startsWith("cliente:") ? accion.slice(8) : null;

  function traerSaldos(refrescar = true) {
    return datos("saldos", listarSaldos, (todo) => {
      cuentas = todo;
      cargadoEn = Date.now();
      dibujarLista();
      if (elegido) dibujarCuenta();
      // Si se tocó un cliente en el Inicio, se abre su cuenta apenas están los datos.
      if (abrirAlLlegar && cuentaDe(abrirAlLlegar)) {
        const id = abrirAlLlegar;
        abrirAlLlegar = null;
        abrirCuenta(id);
      }
    }, refrescar);
  }

  async function traerCuenta(cantidad = Math.max(TANDA, movimientos.length)) {
    const id = elegido;
    if (!id) return;
    try {
      const nuevos = await Promise.all([listarMovimientosDeCliente(id, { cantidad }), listarNotasDeCliente(id)]);
      if (elegido !== id || senal.aborted) return;
      [movimientos, notas] = nuevos;
      dibujarHistorial();
      dibujarNotas();
    } catch (err) {
      if (elegido !== id || senal.aborted) return;
      if (!movimientos.length) listaMovimientos.innerHTML = "";
      $("movAyuda").textContent = "No pude traer el historial. " + textoError(err);
    }
  }

  async function traerTodo() {
    await Promise.all([traerSaldos(), traerCuenta()]);
    dibujarHistorial(); // se calcula hacia atrás desde el saldo de hoy
  }

  // La PC queda abierta todo el día: si se anotó algo desde el celular, se ve al volver.
  window.addEventListener("focus", () => {
    if (!mov && !hayCapa() && Date.now() - cargadoEn > REFRESCO_MS) traerTodo();
  }, { signal: senal });

  return traerSaldos(false);
}
