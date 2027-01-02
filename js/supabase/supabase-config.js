// =============================================================
//  SOLO PARA LA VISTA PREVIA — NO PUBLICAR
// -------------------------------------------------------------
//  Reemplaza a Supabase por datos inventados que viven en el
//  navegador. No se conecta a la base del kiosco: se puede tocar
//  todo sin miedo. Para empezar de cero: "Reiniciar" abajo.
// =============================================================

// Para ver otros momentos del día: pages/caja.html?ahora=2027-01-02T10:15 (o ?ahora=real).
{
  const pedida = new URLSearchParams(location.search).get("ahora");
  if (pedida) {
    if (pedida === "real") sessionStorage.removeItem("demo:corrido");
    else sessionStorage.setItem("demo:corrido", new Date(pedida) - Date.now());
  }
  const corrido = Number(sessionStorage.getItem("demo:corrido"));
  if (corrido) {
    const Real = Date;
    globalThis.Date = class extends Real {
      constructor(...a) { if (a.length) super(...a); else super(Real.now() + corrido); }
      static now() { return Real.now() + corrido; }
    };
  }
}

const CLAVE = "periquete:demo:caja2";
const UID = "00000000-0000-4000-8000-000000000001";
const usuario = { id: UID, email: "demo@ejemplo.com" };

const dia = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const base = (n = 0) => ({ creado_por: UID, fecha_creacion: new Date(Date.now() + n * 864e5).toISOString() });

function inventar() {
  let semilla = 7;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const producto = ([nombre, marca, detalle, precio, cantidad, codigo_barras, rubro, vence], i) => ({
    id: `p${i}`, nombre, marca, detalle, precio, cantidad, codigo_barras, rubro,
    tiene_vencimiento: vence != null, fecha_vencimiento: vence != null ? dia(vence) : "", perecedero: null, ...base(),
  });
  const ganancias = [];
  for (let n = -190; n <= -1; n++) {
    const fecha = dia(n);
    const finde = [0, 6].includes(new Date(fecha + "T12:00").getDay());
    ganancias.push({ id: fecha, fecha, monto: Math.round((60000 + azar() * 50000) * (finde ? 1.3 : 1) / 100) * 100, observacion: azar() > 0.93 ? "mucha venta" : "", ...base(n) });
  }
  const clientes = [["Marta Ejemplo", "2356 400000", "paga los viernes"], ["Raúl Ejemplo", "", ""], ["Lucía Ejemplo", "400000", ""], ["Tito Ejemplo", "", ""],
    ["Ángela Prueba", "", "vecina"], ["Beto Prueba", "", ""], ["Carmen Prueba", "", ""], ["Darío Prueba", "", ""], ["Elsa Prueba", "", ""]]
    .map(([nombre, telefono, notas], i) => ({ id: `c${i}`, nombre, telefono, notas, archivado: false, ...base(-90) }));
  const movimientos = [["c0", "cargo", 5800, "mercadería", -16], ["c0", "pago", 3000, "", -12], ["c0", "cargo", 4350.5, "pan, leche y yerba", -5], ["c0", "cargo", 1200, "alfajor", -1],
    ["c0", "pago", 2000, "", -1, "transferencia"], ["c0", "cargo", 2900, "pan lactal", 0], ["c1", "cargo", 9400, "gaseosas", -4], ["c2", "cargo", 2100, "pan", -1], ["c2", "pago", 2100, "", 0],
    ["c4", "cargo", 3100, "fiambre", -40], ["c4", "pago", 4000, "pagó de más", -38], ["c5", "cargo", 15600, "varios", -33], ["c6", "cargo", 780, "", -2],
    ...Array.from({ length: 45 }, (_, k) => ["c7", k % 9 === 8 ? "pago" : "cargo", k % 9 === 8 ? 8000 : 1000 + k * 10, "", -60 + k])]
    .map(([cliente_id, tipo, monto, detalle, n, medio], i) => ({ id: `m${i}`, cliente_id, tipo, monto, detalle, fecha: dia(n), medio: tipo === "pago" ? medio || "efectivo" : null, corregido_en: null, monto_original: null, ...base(n - (100 - i) / 1e5) }));
  return {
    usuarios: [{ id: UID, nombre: "Javi", email: usuario.email, rol: "admin", activo: true }],
    productos: [
      ["Gaseosa cola", "Marca Sol", "2,25 L", 4200, 12, "7790000000010", "Bebidas"],
      ["Yerba mate suave", "La Pampeana", "1 kg", 5300, 8, "", "Almacén"],
      ["Alfajor triple", "Don Cacho", "70 g", 1200, 30, "", "Golosinas y snacks", 20],
      ["Leche entera", "Tambo Viejo", "1 L", 1850, 10, "", "Lácteos", 3],
      ["Yogur frutilla", "Tambo Viejo", "190 g", 1100, 6, "", "Lácteos", -1],
      ["Lavandina", "Brillo", "1 L", 1500, 9, "", "Limpieza"],
      ["Pan lactal", "Miga", "500 g", 2900, 4, "", "Panadería", 5],
    ].map(producto),
    ganancias, clientes, movimientos,
    notas: [{ id: "n0", cliente_id: "c0", texto: "debe 2 envases", hecho: false, ...base() }],
  };
}

let datos;
try { datos = JSON.parse(localStorage.getItem(CLAVE)); } catch { /* se inventan de nuevo */ }
datos ??= inventar();
const persistir = () => localStorage.setItem(CLAVE, JSON.stringify(datos));

// Lo mismo que la vista kiosco.cuentas de la base.
function saldos() {
  return datos.clientes.map((c) => {
    const ms = datos.movimientos.filter((m) => m.cliente_id === c.id);
    const suma = (pago) => ms.filter((m) => (m.tipo === "pago") === pago).reduce((s, m) => s + Math.round(m.monto * 100), 0) / 100;
    const mayor = (lista) => lista.sort().at(-1) ?? null;
    return { ...c, fiado: suma(false), pagado: suma(true), saldo: Math.round((suma(false) - suma(true)) * 100) / 100, movimientos: ms.length,
      ultimo_movimiento: mayor(ms.map((m) => m.fecha_creacion)), ultimo_pago: mayor(ms.filter((m) => m.tipo === "pago").map((m) => m.fecha)),
      anotaciones: datos.notas.filter((n) => n.cliente_id === c.id && !n.hecho).length };
  });
}

class Consulta {
  constructor(tabla) { this.tabla = tabla; this.filtros = []; this.ordenes = []; this.modo = "leer"; }
  select() { return this; }
  insert(fila) { this.modo = "insertar"; this.fila = fila; return this; }
  update(cambios) { this.modo = "cambiar"; this.cambios = cambios; return this; }
  delete() { this.modo = "borrar"; return this; }
  eq(campo, valor) { this.filtros.push((f) => f[campo] === valor); return this; }
  gte(campo, valor) { this.filtros.push((f) => f[campo] >= valor); return this; }
  lt(campo, valor) { this.filtros.push((f) => f[campo] < valor); return this; }
  range(a, b) { this.tanda = [a, b + 1]; return this; }
  limit() { return this; }
  order(campo, { ascending = true } = {}) { this.ordenes.push([campo, ascending ? 1 : -1]); return this; }
  single() { this.una = true; return this; }
  maybeSingle() { this.una = true; return this; }
  then(ok, mal) { return this.ejecutar().then(ok, mal); }
  async ejecutar() {
    await new Promise((r) => setTimeout(r, 120)); // como si fuera internet
    const cumple = (f) => this.filtros.every((pasa) => pasa(f));
    const tabla = this.tabla === "cuentas" ? saldos() : datos[this.tabla];
    let filas = [];
    if (this.modo === "insertar") {
      const nueva = { id: crypto.randomUUID(), ...base(), ...this.fila };
      if (tabla.some((f) => f.id === nueva.id)) return { data: null, error: { code: "23505", message: "duplicado" } };
      tabla.push(nueva);
      filas = [nueva];
    } else {
      filas = tabla.filter(cumple);
      if (this.modo === "cambiar") filas.forEach((f) => {
        if (this.tabla === "movimientos") {
          const { monto = f.monto, tipo = f.tipo, fecha = f.fecha } = this.cambios;
          if (monto !== f.monto) f.monto_original ??= f.monto;
          if (monto !== f.monto || tipo !== f.tipo || fecha !== f.fecha) f.corregido_en = new Date().toISOString();
        }
        Object.assign(f, this.cambios);
      });
      if (this.modo === "borrar") datos[this.tabla] = tabla.filter((f) => !cumple(f));
    }
    if (this.modo !== "leer") persistir();
    filas = [...filas].sort((a, b) => {
      for (const [campo, signo] of this.ordenes) {
        const d = String(a[campo]).localeCompare(String(b[campo])) * signo;
        if (d) return d;
      }
      return 0;
    });
    if (this.tanda) filas = filas.slice(...this.tanda);
    return { data: structuredClone(this.una ? filas[0] ?? null : filas), error: null };
  }
}

// ---------- Caja: lo mismo que hacen las funciones kiosco.caja_* ----------
function cajasInventadas() {
  const ayer = dia(-1);
  const a = (fecha, hora) => new Date(`${fecha}T${hora}:00`).toISOString();
  const montos = [3200, 1850, 5400, 12600, 900, 7300, 2100, 4450, 15800, 1200, 6700, 3950];
  const cerrada = { id: "caja-ayer", fecha: ayer, abierta_en: a(ayer, "08:02"), cerrada_en: a(ayer, "23:41") };
  const total = montos.reduce((s, m) => s + m, 0);
  const g = datos.ganancias.find((x) => x.fecha === ayer);
  if (g) Object.assign(g, { monto: total, caja_id: cerrada.id });
  return {
    cajas: [cerrada],
    ingresos: montos.map((monto, i) => ({ id: `ingreso-${i}`, caja_id: cerrada.id, monto, anotado_en: a(ayer, `${String(9 + i).padStart(2, "0")}:${10 + i * 3}`), anulado_en: null })),
  };
}
datos.caja ??= cajasInventadas();

const renglones = (c) => {
  if (!c) return [];
  const amanecer = +new Date(`${c.fecha}T06:00:00`);
  const desde = Math.min(+new Date(c.abierta_en), amanecer);
  const hasta = Math.min(c.cerrada_en ? +new Date(c.cerrada_en) : Infinity, amanecer + 864e5);
  const pagos = datos.movimientos
    .filter((m) => m.tipo === "pago" && +new Date(m.fecha_creacion) >= desde && +new Date(m.fecha_creacion) < hasta)
    .map((m) => ({ id: m.id, monto: m.monto, anotado_en: m.fecha_creacion, anulado_en: null, cliente_id: m.cliente_id, cliente: datos.clientes.find((k) => k.id === m.cliente_id)?.nombre || "" }));
  return [...datos.caja.ingresos.filter((i) => i.caja_id === c.id), ...pagos].sort((x, y) => y.anotado_en.localeCompare(x.anotado_en));
};
const sumar = (c) => renglones(c).filter((i) => !i.anulado_en).reduce((s, i) => s + i.monto, 0);
const llevar = (c, reemplazar) => {
  const total = sumar(c);
  const g = datos.ganancias.find((x) => x.fecha === c.fecha);
  if (!g) { if (total) datos.ganancias.push({ id: c.fecha, fecha: c.fecha, monto: total, observacion: "", caja_id: c.id, ...base() }); }
  else if (g.caja_id === c.id || reemplazar) Object.assign(g, { monto: total, caja_id: c.id });
};
const CAJA = {
  caja_estado({ p_todo = false } = {}) {
    const c = datos.caja.cajas.find((x) => !x.cerrada_en) ?? [...datos.caja.cajas].sort((x, y) => y.fecha.localeCompare(x.fecha))[0];
    const todos = renglones(c);
    return { caja: c ?? null, total: sumar(c), cantidad: todos.filter((i) => !i.anulado_en).length, completo: p_todo || todos.length <= 30, ingresos: p_todo ? todos : todos.slice(0, 30) };
  },
  caja_abrir({ p_ayer }) {
    const fecha = dia(p_ayer && new Date().getHours() < 6 ? -1 : 0);
    const abierta = datos.caja.cajas.find((x) => !x.cerrada_en);
    if (abierta && abierta.fecha !== fecha) return { resultado: "hay_otra_abierta" };
    const c = datos.caja.cajas.find((x) => x.fecha === fecha);
    if (c) c.cerrada_en = null;
    else datos.caja.cajas.push({ id: crypto.randomUUID(), fecha, abierta_en: new Date().toISOString(), cerrada_en: null });
    return { resultado: "abierta" };
  },
  caja_anotar({ p_id, p_caja_id, p_monto, p_anotado_en }) {
    const c = datos.caja.cajas.find((x) => x.id === p_caja_id);
    if (!c) return { resultado: "sin_caja" };
    if (!datos.caja.ingresos.some((i) => i.id === p_id)) datos.caja.ingresos.push({ id: p_id, caja_id: c.id, monto: p_monto, anotado_en: p_anotado_en, anulado_en: null });
    if (c.cerrada_en) llevar(c);
    return { resultado: "anotado" };
  },
  caja_corregir({ p_id, p_monto, p_quitar }) {
    const i = datos.caja.ingresos.find((x) => x.id === p_id);
    if (!i) return { resultado: "no_existe" };
    if (p_monto != null) i.monto = p_monto;
    if (p_quitar != null) i.anulado_en = p_quitar ? new Date().toISOString() : null;
    const c = datos.caja.cajas.find((x) => x.id === i.caja_id);
    if (c.cerrada_en) llevar(c);
    return { resultado: "corregido" };
  },
  caja_cerrar({ p_caja_id, p_total, p_si_hay }) {
    const c = datos.caja.cajas.find((x) => x.id === p_caja_id);
    const total = sumar(c);
    if (c.cerrada_en) return { resultado: "cerrada", total };
    if (total !== p_total) return { resultado: "cambio", total };
    const g = datos.ganancias.find((x) => x.fecha === c.fecha);
    if (g && g.caja_id !== c.id && total && g.monto !== total && !p_si_hay) return { resultado: "ya_cargada", a_mano: g.monto, total };
    c.cerrada_en = new Date().toISOString();
    llevar(c, p_si_hay === "caja");
    return { resultado: "cerrada", total };
  },
};
function rpc(nombre, parametros) {
  const pedido = (async () => {
    await new Promise((listo) => setTimeout(listo, 120));
    if (!navigator.onLine) return { data: null, error: { message: "fetch: sin internet" } };
    const r = CAJA[nombre](parametros ?? {});
    persistir();
    return { data: structuredClone(nombre === "caja_estado" ? r : { ...r, estado: CAJA.caja_estado() }), error: null };
  })();
  pedido.abortSignal = () => pedido;
  return pedido;
}

// pages/caja.html?ejemplo=1: un día por la mitad, para mostrar cómo se ve.
if (new URLSearchParams(location.search).has("ejemplo")) {
  datos.caja = cajasInventadas();
  const a = (hora) => new Date(`${dia(0)}T${hora}:00`).toISOString();
  datos.caja.cajas.push({ id: "caja-hoy", fecha: dia(0), abierta_en: a("08:04"), cerrada_en: null });
  [["08:11", 2400], ["08:26", 5150], ["08:47", 1300], ["09:02", 8900], ["09:20", 3600], ["09:38", 950], ["10:05", 12600], ["10:19", 4200], ["10:31", 2650]]
    .forEach(([hora, monto], i) => datos.caja.ingresos.push({ id: `hoy-${i}`, caja_id: "caja-hoy", monto, anotado_en: a(hora), anulado_en: null }));
  datos.movimientos = datos.movimientos.filter((x) => x.id !== "pago-hoy");
  datos.movimientos.push({ id: "pago-hoy", cliente_id: datos.clientes[1].id, tipo: "pago", monto: 5000, medio: "efectivo", detalle: "", fecha: dia(0), creado_por: UID, fecha_creacion: a("09:52") });
  persistir();
}

const SALIO = "periquete:demo:salio";
const activo = () => (sessionStorage.getItem(SALIO) ? null : usuario);
const sinEfecto = async () => ({ data: {}, error: null });
export const supabase = {
  from: (tabla) => new Consulta(tabla),
  rpc,
  auth: {
    getUser: async () => ({ data: { user: activo() }, error: null }),
    getSession: async () => ({ data: { session: activo() && { user: usuario, access_token: "demo" } }, error: null }),
    signInWithPassword: async () => { sessionStorage.removeItem(SALIO); return { data: {}, error: null }; },
    signOut: async () => { sessionStorage.setItem(SALIO, "1"); return { error: null }; },
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    resetPasswordForEmail: sinEfecto,
    updateUser: sinEfecto,
  },
};

const cinta = document.createElement("div");
cinta.style.cssText = "position:relative;z-index:35;display:flex;gap:10px;justify-content:center;align-items:center;padding:3px 10px;background:#1a1513;color:#fff;font:600 13px/1.4 system-ui";
cinta.innerHTML = 'Vista previa con datos inventados <button type="button" style="min-height:32px;padding:0 8px;background:none;border:0;color:#ffe100;font:inherit;text-decoration:underline">Reiniciar</button>';
cinta.querySelector("button").addEventListener("click", () => {
  Object.keys(localStorage).filter((k) => k.startsWith("periquete:")).forEach((k) => localStorage.removeItem(k));
  sessionStorage.clear();
  location.reload();
});
if (!document.body.classList.contains("login-page")) document.body.prepend(cinta);
