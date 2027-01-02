// =============================================================
//  SOLO PARA LA VISTA PREVIA — NO PUBLICAR
// -------------------------------------------------------------
//  Reemplaza a Supabase por datos inventados que viven en el
//  navegador. No se conecta a la base del kiosco: se puede tocar
//  todo sin miedo. Para empezar de cero: "Reiniciar" abajo.
// =============================================================

const CLAVE = "periquete:demo:cuentas1";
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

const SALIO = "periquete:demo:salio";
const activo = () => (sessionStorage.getItem(SALIO) ? null : usuario);
const sinEfecto = async () => ({ data: {}, error: null });
export const supabase = {
  from: (tabla) => new Consulta(tabla),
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
