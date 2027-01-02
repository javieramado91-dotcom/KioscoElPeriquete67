// =============================================================
//  VENTAS (mostrador)
// -------------------------------------------------------------
//  Pensada para cuando hay fila: pistola o un toque, mirar el
//  total y cobrar.
//   - PC: un solo campo para todo. La pistola agrega sola; un
//     nombre busca; un número es un importe suelto. Enter agrega
//     y, con el campo vacío, cobra.
//   - Celular: cámara que lee varios seguidos, importe con teclas
//     grandes y el total siempre abajo.
//   - Lo que no lleva código (pan, fiambre, verdura) son botones:
//     por unidad suma uno; por peso pregunta los gramos.
//  La venta en curso y las que esperan quedan en el equipo: no se
//  pierden si se recarga. Cobrar no espera a internet.
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { avisar, textoError } from "../nucleo/avisos.js";
import { alVolver, crearModal, hayCapa } from "../nucleo/capa.js";
import { conDatos } from "../nucleo/datos.js";
import { alPasarPistola, usaPistola } from "../nucleo/pistola.js";
import { escanearCodigo } from "../components/scanner.js";
import { editarRenglon, pedirImporte, pesar } from "../components/teclado.js";
import { compartirTicket, elegirAncho, imprimirTicket, ticketConBotones } from "../components/ticket.js";
import { cargarEnVenta } from "../components/falta-codigo.js";
import { actualizarProducto, buscarEnListaPorCodigo, filtrarPorTexto, listarProductos, sinCodigo } from "../services/productos.service.js";
import { listarSaldos } from "../services/cuentas.service.js";
import { anularVenta, juntarVentas, listarVentas, registrarVenta, traerVenta } from "../services/ventas.service.js";
import { actualizarCaja, alCambiarCaja, cuantoEspera, verCaja } from "../services/caja.service.js";
import { leerImporte, situacionCaja } from "../utils/caja.js";
import { normalizar } from "../utils/cuentas.js";
import { limpiarCodigo, pareceCodigo } from "../utils/codigos.js";
import { formatearMoneda } from "../utils/format.js";
import { RUBROS } from "../utils/rubros.js";
import { importeDe, renglonDe, renglonSuelto, sumarRenglon, textoCantidad, totalDe, vueltos } from "../utils/venta.js";
import { escaparHTML } from "../utils/html.js";

const GUARDADO = "periquete:venta"; // { actual: [renglones], espera: [{ desde, renglones }] }
const ENTRE_ENTER_MS = 600;         // un Enter repetido no cobra sin querer
const REFRESCO_MS = 60000;
const MAXIMO_RESULTADOS = 24;

const hora = (iso) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
const cosas = (renglones) => renglones.reduce((n, r) => n + (r.por_peso ? 1 : r.cantidad), 0);
const rubroCorto = (r) => (r === "Frutas y verduras" ? "Verduras" : r.split(" y ")[0]);
const ordenRubro = (p) => { const i = RUBROS.indexOf(p.rubro); return i < 0 ? RUBROS.length : i; };

function leerGuardado() {
  try {
    const { actual, espera } = JSON.parse(localStorage.getItem(GUARDADO));
    return { actual: actual ?? [], espera: espera ?? [] };
  } catch {
    return { actual: [], espera: [] };
  }
}

/** Aviso de oído: el que atiende mira al cliente, no la pantalla. */
function sonarFalta() {
  try {
    const audio = new AudioContext();
    const tono = audio.createOscillator();
    const volumen = audio.createGain();
    volumen.gain.value = 0.12;
    tono.frequency.value = 220;
    tono.connect(volumen).connect(audio.destination);
    tono.start();
    tono.stop(audio.currentTime + 0.35);
    tono.onended = () => audio.close();
  } catch { /* sin sonido */ }
}

export function montar({ raiz, $, user, datos, senal, accion }) {
  const pistola = usaPistola();
  raiz.innerHTML = `
    <div id="ventaAviso" class="message" role="status"></div>
    <div class="venta">
      <div class="venta-elegir">
        <form class="venta-buscar${pistola ? " consulta" : ""}" id="formBuscar" novalidate>
          ${pistola ? "" : `
            <button type="button" class="btn btn-grande btn-anotar" id="btnCamara">${icono("escanear")} Escanear</button>
            <button type="button" class="btn btn-grande btn-oscuro" id="btnImporte">$ Importe</button>`}
          <label class="buscador">${icono("buscar")}
            <input type="text" id="campo" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-label="Producto, código o importe"
              placeholder="${pistola ? "Pistola, nombre o importe" : "Buscar por nombre"}" /></label>
          ${pistola ? '<p class="venta-pista" id="pista"></p>' : ""}
        </form>
        <div class="chips venta-rubros" id="rubros" role="group" aria-label="Rubro"></div>
        <div class="venta-grilla" id="grilla"></div>
        <button type="button" class="ver-mas" id="btnUltimas">${icono("cuentas")} Últimas ventas</button>
      </div>

      <section class="venta-ticket" id="ticket" aria-label="Venta">
        <div class="venta-espera" id="espera"></div>
        <div class="venta-ultimo" id="ultimo" aria-live="polite"></div>
        <ul class="venta-renglones" id="renglones"></ul>
        <div class="venta-pie">
          <button type="button" class="venta-total" id="btnDetalle" aria-expanded="false" aria-controls="renglones">
            <span id="cuantos">Total</span><strong class="cifra" id="total"></strong></button>
          <p class="venta-vuelto" id="vuelto" aria-label="Vuelto"></p>
          <button type="button" class="btn btn-grande btn-anotar" id="btnCobrar">Cobrar${pistola ? " <kbd>Enter</kbd>" : ""}</button>
          <div class="venta-otros">
            <button type="button" class="btn btn-suave" id="btnCuenta">${icono("persona")} A cuenta</button>
            <button type="button" class="btn btn-suave" id="btnEsperar">${icono("espera")} En espera</button>
            <button type="button" class="btn btn-suave" id="btnVaciar">${icono("borrar")} Borrar</button>
          </div>
        </div>
      </section>
    </div>

    <div class="modal-overlay" id="modalCuenta">
      <form class="modal-card" id="formCuenta" role="dialog" aria-modal="true" aria-labelledby="cuentaTitulo" novalidate>
        <div class="modal-header"><h2 class="modal-titulo" id="cuentaTitulo"></h2>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button></div>
        <label class="buscador">${icono("buscar")}
          <input type="text" id="quien" autocomplete="off" enterkeyhint="go" aria-label="Cliente" placeholder="¿A nombre de quién?" /></label>
        <ul class="lista venta-clientes" id="clientes"></ul>
      </form>
    </div>

    <div class="modal-overlay" id="modalTicket">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="ticketTitulo">
        <div class="modal-header"><h2 class="modal-titulo" id="ticketTitulo"></h2>
          <button type="button" class="modal-cerrar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button></div>
        <div id="ticketCuerpo"></div>
      </div>
    </div>`;

  const campo = $("campo");
  let { actual, espera } = leerGuardado();
  let productos = null;
  let clientes = [];
  let rubro = "todos";
  let ultimoCambio = 0;
  let mensaje = null; // lo de la franja de arriba: { html, clase }

  const enfocar = () => { if (pistola && !hayCapa()) campo.focus(); };
  const guardar = () => localStorage.setItem(GUARDADO, JSON.stringify({ actual, espera }));

  // ---------- Dibujar ----------
  function pintarTicket() {
    guardar();
    const total = totalDe(actual);
    const n = cosas(actual);
    $("total").textContent = formatearMoneda(total);
    $("cuantos").innerHTML = n ? `Total <small>${n === 1 ? "1 cosa" : `${n} cosas`}</small>` : "Total";
    $("ticket").classList.toggle("vacia", !n);
    for (const id of ["btnCobrar", "btnCuenta", "btnEsperar", "btnVaciar"]) $(id).disabled = !n;
    if (!n) abrirDetalle(false);
    $("vuelto").innerHTML = n ? "<em>Vuelto</em>" + vueltos(total).map(([con, vuelto]) =>
      `<span>Con ${formatearMoneda(con)}<b>${formatearMoneda(vuelto)}</b></span>`).join("") : "";
    // El último arriba: es el que se acaba de pasar.
    $("renglones").innerHTML = actual.map((r, i) => `
      <li class="venta-renglon" data-i="${i}">
        <button type="button" class="venta-que" data-hacer="editar"><strong>${escaparHTML(r.nombre)}</strong><span>${textoCantidad(r)}</span></button>
        ${r.por_peso || !r.producto_id ? "" : `
          <span class="venta-cantidad"><button type="button" data-hacer="menos" aria-label="Uno menos">${icono("menos")}</button>
          <button type="button" data-hacer="mas" aria-label="Uno más">${icono("mas")}</button></span>`}
        <strong class="cifra">${formatearMoneda(r.importe)}</strong>
        <button type="button" class="btn-icono" data-hacer="sacar" aria-label="Sacar ${escaparHTML(r.nombre)}">${icono("cerrar")}</button>
      </li>`).reverse().join("");
    $("espera").innerHTML = espera.map((v, i) => `
      <button type="button" class="chip" data-retomar="${i}">${icono("espera")} ${hora(v.desde)} · ${formatearMoneda(totalDe(v.renglones))}</button>`).join("");
    pintarUltimo();
    for (const b of $("grilla").querySelectorAll("[data-producto]")) ponerCuenta(b);
  }

  function pintarUltimo() {
    const r = actual.at(-1);
    const franja = $("ultimo");
    franja.className = `venta-ultimo ${mensaje?.clase ?? (r ? "producto" : "")}`;
    franja.innerHTML = mensaje?.html ?? (r
      ? `<span><strong>${escaparHTML(r.nombre)}</strong><small>${textoCantidad(r)}</small></span>
         <b class="cifra">${formatearMoneda(r.importe)}</b>
         <button type="button" data-hacer="sacar-ultimo">Sacar</button>`
      : `<span>${pistola ? "Pasá el primer producto" : "Escaneá o tocá el primer producto"}</span>`);
  }

  function ponerCuenta(boton) {
    const n = actual.filter((r) => r.producto_id === boton.dataset.producto).reduce((s, r) => s + (r.por_peso ? 1 : r.cantidad), 0);
    if (n) boton.dataset.cuenta = n;
    else delete boton.dataset.cuenta;
  }

  const esImporte = (texto) => /^[\d.,+$\s]+$/.test(texto);
  const buscados = () => {
    const texto = campo.value.trim();
    return texto && !esImporte(texto) ? filtrarPorTexto(productos ?? [], texto).slice(0, MAXIMO_RESULTADOS) : null;
  };

  function pintarGrilla() {
    if (!productos) return;
    const encontrados = buscados();
    const sueltos = sinCodigo(productos).filter((p) => p.precio > 0)
      .sort((a, b) => ordenRubro(a) - ordenRubro(b) || a.nombre.localeCompare(b.nombre, "es"));
    const rubros = [...new Set(sueltos.map((p) => p.rubro))];
    if (!rubros.includes(rubro)) rubro = "todos";
    $("rubros").hidden = Boolean(encontrados) || rubros.length < 2;
    $("rubros").innerHTML = ["todos", ...rubros].map((r) => `
      <button type="button" class="chip" data-rubro="${escaparHTML(r)}" aria-pressed="${r === rubro}">${r === "todos" ? "Todo" : escaparHTML(rubroCorto(r))}</button>`).join("");

    const lista = encontrados ?? sueltos.filter((p) => rubro === "todos" || p.rubro === rubro);
    $("grilla").innerHTML = lista.map((p, i) => `
      <button type="button" class="venta-boton${p.por_peso ? " por-peso" : ""}${encontrados && i === 0 ? " primero" : ""}" data-producto="${escaparHTML(p.id)}">
        <strong>${escaparHTML(p.nombre)}</strong>
        ${encontrados ? `<small>${escaparHTML([p.marca, p.detalle].filter(Boolean).join(" · "))}</small>` : ""}
        <span><b class="cifra">${formatearMoneda(p.precio)}</b>${p.por_peso ? " /kg" : ""}</span>
      </button>`).join("") || (encontrados
      ? '<p class="vacio">No hay ninguno con ese nombre. Para cobrarlo igual, escribí el importe.</p>'
      : `<div class="vacio venta-sin-botones"><p>Acá van a estar el pan, los fiambres, la verdura y todo lo que no tiene código, para cobrarlo de un toque.</p>
          <a href="precios.html" data-seccion="precios" data-accion="sin-codigo" class="btn btn-oscuro">Ponerles precio</a></div>`);
    for (const b of $("grilla").querySelectorAll("[data-producto]")) ponerCuenta(b);
  }

  function pintarPista() {
    if (!pistola) return;
    const texto = campo.value.trim();
    let pista = actual.length ? "Enter cobra." : "Un nombre busca, un número es un importe suelto.";
    if (texto && esImporte(texto)) {
      const { monto, error } = leerImporte(texto);
      pista = pareceCodigo(texto) ? "Enter busca ese código." : monto ? `Enter agrega ${formatearMoneda(monto)} como Varios.` : error || "";
    } else if (texto) {
      const [primero] = buscados();
      pista = primero ? `Enter agrega ${primero.nombre}.` : "";
    }
    $("pista").textContent = pista;
  }

  function pintarAviso() {
    const esperan = cuantoEspera();
    const caja = verCaja()?.caja;
    const aviso = $("ventaAviso");
    if (!navigator.onLine) {
      aviso.textContent = `Sin internet. Seguí vendiendo: ${esperan ? `hay ${esperan} sin subir, guardadas en este equipo` : "queda todo guardado en este equipo"} y se sube solo cuando vuelva.`;
    } else if (caja && situacionCaja(caja).estado === "vencida") {
      aviso.innerHTML = 'Quedó abierta la caja de otro día. Lo de hoy se suma aparte. <a href="caja.html" data-seccion="caja">Cerrala cuando puedas</a>';
    } else aviso.textContent = "";
  }

  // ---------- Agregar ----------
  function agregar(renglon) {
    actual = sumarRenglon(actual, renglon);
    mensaje = null;
    ultimoCambio = performance.now();
    pintarTicket();
  }

  async function elegir(producto) {
    const renglon = producto.por_peso ? await pesar(producto) : renglonDe(producto, 1);
    if (senal.aborted) return;
    if (renglon) {
      agregar(renglon);
      limpiarCampo();
    }
    enfocar();
  }

  function limpiarCampo() {
    const buscaba = Boolean(campo.value);
    campo.value = "";
    if (buscaba) pintarGrilla();
    pintarPista();
  }

  /** Lo agrega y devuelve cómo contarlo; null si hay que preguntar algo. */
  function agregarPorCodigo(codigo) {
    const producto = buscarEnListaPorCodigo(productos ?? [], codigo)[0];
    if (!producto || producto.por_peso) return null;
    agregar(renglonDe(producto, 1));
    return `${producto.nombre}, ${formatearMoneda(producto.precio)}. Total ${formatearMoneda(totalDe(actual))}`;
  }

  let faltantes = Promise.resolve(); // de a uno, mientras se siguen pasando los otros
  async function atenderCodigo(codigo) {
    if (!productos) await primeraVez;
    if (agregarPorCodigo(codigo)) return pintarPista();
    const pesable = buscarEnListaPorCodigo(productos ?? [], codigo)[0];
    faltantes = faltantes.then(() => (senal.aborted ? null : pesable ? elegir(pesable) : preguntarFalta(codigo)));
    return faltantes;
  }

  async function preguntarFalta(codigo) {
    sonarFalta();
    const renglon = await cargarEnVenta({
      codigo,
      uid: user.id,
      // Pudo cargarse recién desde otro equipo: se mira mientras se pregunta.
      buscar: async () => {
        await traer();
        return buscarEnListaPorCodigo(productos ?? [], codigo)[0] ?? null;
      },
      alGuardar: (producto, renglonNuevo) => {
        productos?.push(producto);
        renglonNuevo.producto_id = producto.id;
        if (!senal.aborted) pintarTicket();
        traer();
      },
    });
    if (renglon && !senal.aborted) agregar(renglon);
    enfocar();
  }

  alPasarPistola((codigo) => {
    if (hayCapa()) return avisar("Cerrá esta ventana y volvé a pasar el producto.", "error");
    limpiarCampo();
    atenderCodigo(codigo);
  }, senal);

  async function usarCamara() {
    for (;;) {
      const codigo = await escanearCodigo({ titulo: "Pasá los productos de a uno", alLeer: agregarPorCodigo });
      if (!codigo || senal.aborted) return;
      await atenderCodigo(codigo); // no estaba: se resuelve y se sigue leyendo
    }
  }
  $("btnCamara")?.addEventListener("click", usarCamara);
  // Estando acá, el botón amarillo de la barra también lee para la venta.
  document.querySelector('.barra [data-accion="escanear"]')?.addEventListener("click", (e) => {
    e.preventDefault();
    if (!hayCapa()) usarCamara();
  }, { signal: senal });
  $("btnImporte")?.addEventListener("click", async () => {
    const renglon = await pedirImporte();
    if (renglon && !senal.aborted) agregar(renglon);
  });

  campo.addEventListener("input", () => { pintarGrilla(); pintarPista(); });
  $("formBuscar").addEventListener("submit", (e) => e.preventDefault());
  campo.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.repeat) return;
    e.preventDefault();
    const texto = campo.value.trim();
    if (!texto) {
      if (performance.now() - ultimoCambio > ENTRE_ENTER_MS) cobrar();
      return;
    }
    if (pareceCodigo(texto)) {
      limpiarCampo();
      atenderCodigo(limpiarCodigo(texto));
    } else if (esImporte(texto)) {
      const { monto } = leerImporte(texto);
      if (!monto) return;
      agregar(renglonSuelto(monto));
      limpiarCampo();
    } else {
      const [primero] = buscados();
      if (primero) elegir(primero);
    }
  });

  $("rubros").addEventListener("click", (e) => {
    const elegido = e.target.closest("[data-rubro]")?.dataset.rubro;
    if (!elegido) return;
    rubro = elegido;
    pintarGrilla();
    enfocar();
  });
  $("grilla").addEventListener("click", (e) => {
    const id = e.target.closest("[data-producto]")?.dataset.producto;
    const producto = id && productos.find((p) => p.id === id);
    if (producto) elegir(producto);
  });

  // ---------- Corregir lo que va ----------
  const conCantidad = (r, cantidad) => ({ ...r, cantidad, importe: importeDe({ ...r, cantidad }) });
  function cambiar(i, renglon) {
    actual = renglon ? actual.map((r, j) => (j === i ? renglon : r)) : actual.filter((_, j) => j !== i);
    mensaje = null;
    ultimoCambio = performance.now();
    pintarTicket();
    pintarPista();
  }
  async function editar(i) {
    const antes = actual[i];
    const r = await editarRenglon(antes);
    if (!r || senal.aborted) return enfocar();
    const { fijar, sacar, ...renglon } = r;
    cambiar(i, sacar ? null : renglon);
    if (fijar && renglon.precio !== antes.precio) {
      const producto = productos?.find((p) => p.id === renglon.producto_id);
      if (producto) producto.precio = renglon.precio;
      actualizarProducto(renglon.producto_id, { precio: renglon.precio })
        .then(() => traer())
        .catch((error) => avisar(`La venta quedó bien, pero no pude guardar el precio nuevo. ${textoError(error)}`, "error"));
    }
    enfocar();
  }
  $("renglones").addEventListener("click", (e) => {
    const hacer = e.target.closest("[data-hacer]")?.dataset.hacer;
    if (!hacer) return;
    const i = Number(e.target.closest("[data-i]").dataset.i);
    if (hacer === "editar") return editar(i);
    const r = actual[i];
    const cantidad = hacer === "sacar" ? 0 : r.cantidad + (hacer === "mas" ? 1 : -1);
    cambiar(i, cantidad ? conCantidad(r, cantidad) : null);
    enfocar();
  });

  function decir(html, clase) {
    mensaje = { html, clase };
    pintarUltimo();
  }
  let deshacer = null;
  $("ultimo").addEventListener("click", (e) => {
    const { hacer, ver } = e.target.closest("button")?.dataset ?? {};
    if (hacer === "sacar-ultimo") {
      const r = actual.at(-1);
      cambiar(actual.length - 1, !r.por_peso && r.cantidad > 1 ? conCantidad(r, r.cantidad - 1) : null);
    }
    if (hacer === "deshacer") { deshacer?.(); deshacer = null; }
    if (ver) return abrirTicket(ver);
    enfocar();
  });

  function vaciar() {
    const borrada = actual;
    actual = [];
    pintarTicket();
    deshacer = () => { actual = [...borrada, ...actual]; mensaje = null; pintarTicket(); pintarPista(); };
    decir('<span>Venta borrada</span><button type="button" data-hacer="deshacer">Deshacer</button>', "listo");
    pintarPista();
    enfocar();
  }
  $("btnVaciar").addEventListener("click", vaciar);

  // ---------- En espera ----------
  function esperar() {
    if (!actual.length) return;
    espera = [...espera, { desde: new Date().toISOString(), renglones: actual }];
    actual = [];
    mensaje = null;
  }
  $("btnEsperar").addEventListener("click", () => { esperar(); pintarTicket(); pintarPista(); enfocar(); });
  $("espera").addEventListener("click", (e) => {
    const i = e.target.closest("[data-retomar]")?.dataset.retomar;
    if (i == null) return;
    const [elegida] = espera.splice(Number(i), 1);
    esperar(); // la que estaba a la vista pasa a esperar
    actual = elegida.renglones;
    mensaje = null;
    ultimoCambio = performance.now();
    pintarTicket();
    pintarPista();
    enfocar();
  });

  // ---------- Cobrar ----------
  function terminar(cliente = null) {
    const vendido = actual;
    const venta = registrarVenta(vendido, cliente);
    actual = [];
    ultimoCambio = performance.now();
    if (cliente) nombres.set(cliente.id, cliente.nombre);
    deshacer = () => {
      anularVenta(venta.id);
      actual = [...vendido, ...actual];
      mensaje = null;
      pintarTicket();
      pintarPista();
    };
    mensaje = {
      clase: "listo",
      html: `${icono("listo")}<span><strong>${cliente ? `A la cuenta de ${escaparHTML(cliente.nombre)}` : "Cobrado"}</strong><b class="cifra">${formatearMoneda(venta.total)}</b></span>
        <button type="button" data-ver="${venta.id}">Ticket</button><button type="button" data-hacer="deshacer">Deshacer</button>`,
    };
    pintarTicket();
    pintarPista();
    pintarAviso();
    enfocar();
  }
  const cobrar = () => { if (actual.length) terminar(); };
  $("btnCobrar").addEventListener("click", cobrar);

  // ---------- A cuenta ----------
  const nombres = new Map(); // id de cliente -> nombre, para el ticket
  const modalCuenta = crearModal($("modalCuenta"), { alCerrar: enfocar });
  const clientesQue = (texto) => clientes.filter((c) => normalizar(c.nombre).includes(normalizar(texto)));
  function pintarClientes() {
    const texto = $("quien").value.trim();
    const lista = clientesQue(texto);
    const exacto = lista.some((c) => normalizar(c.nombre) === normalizar(texto));
    $("clientes").innerHTML = lista.map((c) => `
      <li><button type="button" class="fila" data-cliente="${escaparHTML(c.id)}"><span class="fila-texto"><strong>${escaparHTML(c.nombre)}</strong></span>
        <span class="suave">${c.saldo > 0 ? `debe ${formatearMoneda(c.saldo)}` : "al día"}</span></button></li>`).join("")
      + (texto && !exacto ? `<li><button type="button" class="fila" data-nuevo>${icono("mas")} <span class="fila-texto"><strong>Abrirle cuenta a ${escaparHTML(texto)}</strong></span></button></li>` : "");
  }
  const traerClientes = (refrescar) => datos("saldos", listarSaldos, (cuentas) => {
    clientes = cuentas.filter((c) => !c.archivado);
    cuentas.forEach((c) => nombres.set(c.id, c.nombre));
    if ($("modalCuenta").classList.contains("abierto")) pintarClientes();
  }, refrescar);
  $("btnCuenta").addEventListener("click", () => {
    $("cuentaTitulo").textContent = `Anotar ${formatearMoneda(totalDe(actual))} a cuenta`;
    $("quien").value = "";
    pintarClientes();
    modalCuenta.abrir();
    if (pistola) $("quien").focus();
    traerClientes(true);
  });
  $("quien").addEventListener("input", pintarClientes);
  function anotarA(cliente) {
    modalCuenta.cerrar();
    terminar(cliente);
    setTimeout(() => { if (!senal.aborted) traerClientes(true); }, 1500);
  }
  const clienteNuevo = () => ({ id: crypto.randomUUID(), nombre: $("quien").value.trim(), nuevo: true });
  $("clientes").addEventListener("click", (e) => {
    const boton = e.target.closest("button");
    if (boton?.dataset.cliente) anotarA(clientes.find((c) => c.id === boton.dataset.cliente));
    else if (boton) anotarA(clienteNuevo());
  });
  $("formCuenta").addEventListener("submit", (e) => {
    e.preventDefault();
    const texto = $("quien").value.trim();
    if (!texto) return;
    const lista = clientesQue(texto);
    const exacto = lista.find((c) => normalizar(c.nombre) === normalizar(texto));
    // Con varios parecidos hay que tocar cuál: fiarle a otro es peor que un toque más.
    if (exacto || lista.length === 1) anotarA(exacto ?? lista[0]);
    else if (!lista.length) anotarA(clienteNuevo());
  });

  // ---------- Detalle (celular) ----------
  let soltarDetalle = null;
  function abrirDetalle(abrir) {
    if (abrir === Boolean(soltarDetalle)) return;
    $("ticket").classList.toggle("abierto", abrir);
    $("btnDetalle").setAttribute("aria-expanded", abrir);
    if (abrir) soltarDetalle = alVolver(() => { soltarDetalle = null; $("ticket").classList.remove("abierto"); $("btnDetalle").setAttribute("aria-expanded", false); });
    else { soltarDetalle(); soltarDetalle = null; }
  }
  $("btnDetalle").addEventListener("click", () => {
    if (!pistola && actual.length) abrirDetalle(!soltarDetalle);
  });
  senal.addEventListener("abort", () => soltarDetalle?.());

  // ---------- Ventas hechas ----------
  const modalTicket = crearModal($("modalTicket"), { alCerrar: enfocar });
  let viendo = null;
  let guardadas = [];
  const nombreDe = (venta) => (venta.cliente_id ? venta.cliente_nuevo || nombres.get(venta.cliente_id) || "un cliente" : "");

  async function abrirTicket(id) {
    viendo = juntarVentas(guardadas).find((v) => v.id === id) ?? null;
    if (!viendo) {
      try { viendo = await traerVenta(id); } catch (error) { return avisar(textoError(error), "error"); }
    }
    if (!viendo || senal.aborted) return;
    pintarVerTicket();
    modalTicket.abrir();
    $("ticketCuerpo").querySelector("button")?.focus();
  }
  function pintarVerTicket() {
    $("ticketTitulo").textContent = `${viendo.anulada_en ? "Anulado · " : ""}${hora(viendo.hecha_en)} · ${formatearMoneda(viendo.total)}`;
    $("ticketCuerpo").innerHTML = ticketConBotones(viendo, nombreDe(viendo)) + (viendo.anulada_en ? "" : `
      <div class="ticket-botones ticket-arreglar">
        <button type="button" class="btn btn-suave" data-ticket="corregir">${icono("editar")} Corregir</button>
        <button type="button" class="btn btn-suave btn-borrar" data-ticket="anular">${icono("borrar")} Anular</button>
      </div>`);
  }
  function pintarUltimas() {
    viendo = null;
    const ventas = juntarVentas(guardadas);
    $("ticketTitulo").textContent = "Últimas ventas";
    $("ticketCuerpo").innerHTML = ventas.length ? `<ul class="lista venta-hechas">${ventas.map((v) => `
      <li><button type="button" class="fila" data-venta="${escaparHTML(v.id)}">
        <span class="caja-hora">${hora(v.hecha_en)}</span>
        <span class="fila-texto"><span>${escaparHTML(v.renglones.map((r) => r.nombre).join(", "))}</span>
          ${v.anulada_en ? '<span class="estado">Anulada</span>' : v.error ? '<span class="estado estado-vencido">No se pudo guardar</span>'
            : v.cliente_id ? `<span class="estado estado-nota">A cuenta de ${escaparHTML(nombreDe(v))}</span>` : ""}</span>
        <strong class="cifra">${formatearMoneda(v.total)}</strong></button></li>`).join("")}</ul>`
      : '<p class="vacio">Todavía no hay ventas.</p>';
  }
  $("btnUltimas").addEventListener("click", () => {
    pintarUltimas();
    modalTicket.abrir();
    datos("ventas", listarVentas, (lista) => {
      guardadas = lista;
      if (!viendo && $("modalTicket").classList.contains("abierto")) pintarUltimas();
    });
  });
  $("ticketCuerpo").addEventListener("click", async (e) => {
    const boton = e.target.closest("button");
    if (!boton) return;
    const { venta, ticket, ancho } = boton.dataset;
    if (venta) return abrirTicket(venta);
    if (ancho) { elegirAncho(ancho); return pintarVerTicket(); }
    if (ticket === "imprimir") return imprimirTicket(viendo, nombreDe(viendo));
    if (ticket === "compartir") {
      return compartirTicket(viendo, nombreDe(viendo)).catch((error) => { console.error(error); avisar("No pude compartir el ticket.", "error"); });
    }
    if (ticket === "anular" || ticket === "corregir") {
      const { id, renglones, total } = viendo;
      anularVenta(id);
      modalTicket.cerrar();
      if (ticket === "corregir") { // vuelve al mostrador para arreglarla y cobrarla de nuevo
        esperar();
        actual = renglones;
        mensaje = null;
        ultimoCambio = performance.now();
      } else {
        mensaje = { clase: "listo", html: `<span>Anulada la venta de ${formatearMoneda(total)}</span>` };
      }
      pintarTicket();
      pintarPista();
    }
  });

  // ---------- Datos ----------
  // Se redibuja solo si algo cambió: un botón que se rehace justo al tocarlo no responde.
  let yaLlego;
  const primeraVez = new Promise((r) => { yaLlego = r; });
  async function traer() {
    try {
      await conDatos("productos", listarProductos, (lista) => {
        if (JSON.stringify(lista) === JSON.stringify(productos)) return;
        productos = lista;
        pintarGrilla();
        yaLlego();
      }, { signal: senal, refrescar: Boolean(productos) });
    } catch (error) {
      console.warn("No se pudieron actualizar los productos:", error);
      if (!productos && !senal.aborted) avisar(`No pude traer los productos. ${textoError(error)}`, "error");
    }
    yaLlego();
  }
  const reloj = setInterval(() => { if (!document.hidden && navigator.onLine) traer(); }, REFRESCO_MS);
  senal.addEventListener("abort", () => clearInterval(reloj));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && navigator.onLine) traer(); }, { signal: senal });
  for (const evento of ["online", "offline"]) window.addEventListener(evento, pintarAviso, { signal: senal });
  alCambiarCaja(pintarAviso, senal);
  // Si se hizo clic en cualquier lado, lo que se escribe va igual al campo.
  document.addEventListener("keydown", (e) => {
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && document.activeElement === document.body) enfocar();
  }, { signal: senal });

  pintarTicket();
  pintarPista();
  pintarAviso();
  enfocar();
  actualizarCaja().catch(() => {});
  traerClientes(false);
  if (accion?.startsWith("venta:")) abrirTicket(accion.slice(6));
  return traer();
}
