/** Desenvuelve las respuestas del cliente Supabase y conserva sus errores. */
export async function resultadoSupabase(consulta) {
  const { data, error } = await consulta;
  if (error) throw error;
  return data;
}

export function exigirFila(fila, mensaje = "El registro no existe o no tenés permiso para modificarlo.") {
  if (!fila) throw new Error(mensaje);
  return fila;
}
