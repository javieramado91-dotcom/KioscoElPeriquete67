// CRUD de ganancias diarias en kiosco.ganancias.

import { supabase } from "../supabase/supabase-config.js";
import { exigirFila, resultadoSupabase } from "./supabase-result.js";

const TABLA = "ganancias";
const COLUMNAS = "id,fecha,monto,observacion,creado_por,fecha_creacion";

export async function existeGanancia(fecha) {
  const fila = await resultadoSupabase(
    supabase.from(TABLA).select("id").eq("fecha", fecha).limit(1).maybeSingle(),
  );
  return Boolean(fila);
}

export async function registrarGanancia({ fecha, monto, observacion, uid }) {
  // La PK del documento original y el índice UNIQUE de fecha evitan que dos
  // cargas simultáneas se pisen como podía ocurrir con check-then-set en Firestore.
  try {
    return await resultadoSupabase(
      supabase
        .from(TABLA)
        .insert({
          id: fecha,
          fecha,
          monto: Number(monto),
          observacion: observacion?.trim() || "",
          creado_por: uid,
        })
        .select(COLUMNAS)
        .single(),
    );
  } catch (error) {
    if (error?.code === "23505") {
      throw new Error("Ya existe una ganancia registrada para el " + fecha + ".");
    }
    throw error;
  }
}

export async function listarGanancias() {
  return resultadoSupabase(
    supabase.from(TABLA).select(COLUMNAS).order("fecha", { ascending: false }),
  );
}

export async function eliminarGanancia(fecha) {
  const fila = await resultadoSupabase(
    supabase.from(TABLA).delete().eq("fecha", fecha).select("id").maybeSingle(),
  );
  return exigirFila(fila);
}
