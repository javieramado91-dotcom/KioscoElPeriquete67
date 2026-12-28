// CRUD y filtros locales para kiosco.productos.

import { supabase } from "../supabase/supabase-config.js";
import { exigirFila, resultadoSupabase } from "./supabase-result.js";
import { limpiarCodigo, mismoCodigo } from "../utils/codigos.js";

const TABLA = "productos";
const COLUMNAS =
  "id,nombre,marca,detalle,precio,cantidad,codigo_barras,rubro,tiene_vencimiento,fecha_vencimiento,perecedero,creado_por,fecha_creacion";
const CAMPOS_EDITABLES = [
  "nombre",
  "marca",
  "detalle",
  "precio",
  "cantidad",
  "codigo_barras",
  "rubro",
  "tiene_vencimiento",
  "fecha_vencimiento",
];

export async function listarProductos() {
  return resultadoSupabase(
    supabase.from(TABLA).select(COLUMNAS).order("nombre", { ascending: true }),
  );
}

export async function agregarProducto({
  nombre,
  marca,
  detalle,
  precio,
  cantidad,
  codigo_barras,
  rubro,
  tiene_vencimiento,
  fecha_vencimiento,
  uid,
}) {
  return resultadoSupabase(
    supabase
      .from(TABLA)
      .insert({
        nombre: (nombre || "").trim(),
        marca: (marca || "").trim(),
        detalle: (detalle || "").trim(),
        precio: Number(precio) || 0,
        cantidad: Math.max(0, Math.round(Number(cantidad) || 0)),
        codigo_barras: limpiarCodigo(codigo_barras),
        rubro: (rubro || "Otros").trim(),
        tiene_vencimiento: Boolean(tiene_vencimiento),
        fecha_vencimiento: tiene_vencimiento ? (fecha_vencimiento || "").trim() : "",
        creado_por: uid,
      })
      .select(COLUMNAS)
      .single(),
  );
}

export async function actualizarProducto(id, cambios) {
  const payload = Object.fromEntries(
    CAMPOS_EDITABLES
      .filter((campo) => Object.hasOwn(cambios, campo))
      .map((campo) => [campo, cambios[campo]]),
  );
  // Los campos del modelo viejo dejan de participar una vez editado el producto.
  payload.perecedero = null;

  const fila = await resultadoSupabase(
    supabase.from(TABLA).update(payload).eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}

export async function eliminarProducto(id) {
  const fila = await resultadoSupabase(
    supabase.from(TABLA).delete().eq("id", id).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}

export function filtrarPorTexto(productos, texto) {
  const t = (texto || "").trim().toLowerCase();
  if (!t) return productos;
  const palabras = t.split(/\s+/);
  return productos.filter((p) => {
    const textoProducto = [p.nombre, p.marca, p.detalle]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return palabras.every((palabra) => textoProducto.includes(palabra));
  });
}

export function filtrarPorRubro(productos, rubro) {
  if (!rubro || rubro === "todos") return productos;
  return productos.filter((p) => (p.rubro || "Otros") === rubro);
}

export function buscarEnListaPorCodigo(productos, codigo) {
  return productos.filter((p) => mismoCodigo(p.codigo_barras, codigo));
}
