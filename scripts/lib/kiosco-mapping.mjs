export const CAMPOS_KIOSCO = {
  usuarios: ["nombre", "email", "rol", "activo", "fecha_creacion"],
  ganancias: ["fecha", "monto", "observacion", "creado_por", "fecha_creacion"],
  productos: [
    "nombre", "marca", "detalle", "precio", "cantidad", "codigo_barras", "rubro",
    "tiene_vencimiento", "fecha_vencimiento", "perecedero", "creado_por", "fecha_creacion",
  ],
  clientes: ["nombre", "telefono", "notas", "creado_por", "fecha_creacion"],
  movimientos: [
    "cliente_id", "tipo", "monto", "detalle", "fecha", "creado_por", "fecha_creacion",
  ],
  notas: ["cliente_id", "texto", "hecho", "creado_por", "fecha_creacion"],
};

const NUMERICOS = {
  ganancias: new Set(["monto"]),
  productos: new Set(["precio", "cantidad"]),
  movimientos: new Set(["monto"]),
};

export const COLECCIONES_KIOSCO = Object.keys(CAMPOS_KIOSCO);

export function convertirValorFirestore(value) {
  if (value === null || value === undefined) return value ?? null;
  if (value instanceof Date) {
    return { __tipo: "firestore-timestamp", iso: value.toISOString() };
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new Error("Firestore contiene un número no finito.");
  }
  if (Array.isArray(value)) return value.map(convertirValorFirestore);
  if (typeof value !== "object") return value;

  if (typeof value.toDate === "function") {
    return { __tipo: "firestore-timestamp", iso: value.toDate().toISOString() };
  }
  if (typeof value.toBase64 === "function") {
    return { __tipo: "firestore-bytes", base64: value.toBase64() };
  }
  if (typeof value.path === "string" && value.firestore) {
    return { __tipo: "firestore-reference", path: value.path };
  }
  if (typeof value.latitude === "number" && typeof value.longitude === "number") {
    return { __tipo: "firestore-geopoint", latitude: value.latitude, longitude: value.longitude };
  }

  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) result[key] = convertirValorFirestore(item);
  }
  return result;
}

function valorRelacional(value) {
  if (value?.__tipo === "firestore-timestamp" && typeof value.iso === "string") {
    return value.iso;
  }
  return value;
}

export function mapearDocumentoFirestore(coleccion, documento) {
  const campos = CAMPOS_KIOSCO[coleccion];
  if (!campos) throw new Error("Colección fuera del alcance de Kiosco.");
  if (!documento || typeof documento.id !== "string" || !documento.id) {
    throw new Error("Documento de Firestore sin un ID válido.");
  }

  const origen = convertirValorFirestore(documento.data ?? {});
  if (!origen || Array.isArray(origen) || typeof origen !== "object") {
    throw new Error("El documento de Firestore debe contener un objeto.");
  }

  const row = { id: documento.id, datos_origen: origen };
  for (const campo of campos) {
    if (Object.hasOwn(origen, campo)) {
      const value = valorRelacional(origen[campo]);
      if (NUMERICOS[coleccion]?.has(campo) && value !== null && !Number.isFinite(Number(value))) {
        throw new Error("Firestore contiene un importe o cantidad inválidos.");
      }
      row[campo] = value;
    } else if (coleccion === "ganancias" && campo === "fecha") {
      row[campo] = documento.id;
    } else if (coleccion === "usuarios" && campo === "rol") {
      row[campo] = "usuario";
    } else if (coleccion === "usuarios" && campo === "activo") {
      row[campo] = true;
    } else if (coleccion === "notas" && campo === "hecho") {
      row[campo] = false;
    } else {
      // Keep absent legacy values NULL; creation timestamps get a DB default
      // only for new records created after the migration.
      row[campo] = null;
    }
  }
  if (coleccion === "usuarios" && row.rol === null) row.rol = "usuario";
  if (coleccion === "usuarios" && row.activo === null) row.activo = true;
  if (coleccion === "notas" && row.hecho === null) row.hecho = false;
  return row;
}

function numeroCanonico(value) {
  if (value === null || value === undefined) return value ?? null;
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  return Object.is(number, -0) ? "0" : number.toString();
}

function fechaCanonica(value) {
  if (value === null || value === undefined) return value ?? null;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toISOString();
}

function ordenarObjeto(value) {
  if (Array.isArray(value)) return value.map(ordenarObjeto);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, ordenarObjeto(value[key])]),
    );
  }
  return value;
}

export function normalizarFila(coleccion, row) {
  const numericos = NUMERICOS[coleccion] ?? new Set();
  const normalized = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === "fecha_creacion") normalized[key] = fechaCanonica(value);
    else if (numericos.has(key)) normalized[key] = numeroCanonico(value);
    else normalized[key] = ordenarObjeto(value);
  }
  return JSON.stringify(ordenarObjeto(normalized));
}
