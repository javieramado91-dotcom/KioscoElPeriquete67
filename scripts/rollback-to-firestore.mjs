import { createClient } from "@supabase/supabase-js";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { GeoPoint, Timestamp, getFirestore } from "firebase-admin/firestore";
import { COLECCIONES_KIOSCO, CAMPOS_KIOSCO } from "./lib/kiosco-mapping.mjs";

const FIREBASE_PROJECT_ID = "kioscoelperiquete67";
const SUPABASE_PROJECT_REF = "uxdnedasfycjuopplrdh";
const PAGE_SIZE = 400;
const apply = process.argv.includes("--apply");
const deleteMissing = process.argv.includes("--delete-missing");

if (process.env.FIREBASE_PROJECT_ID !== FIREBASE_PROJECT_ID) {
  throw new Error("Definí FIREBASE_PROJECT_ID=kioscoelperiquete67 antes de continuar.");
}
const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!supabaseUrl || !serviceKey) {
  throw new Error("Se requieren SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno local.");
}
if (new URL(supabaseUrl).hostname !== SUPABASE_PROJECT_REF + ".supabase.co") {
  throw new Error("El destino no es el proyecto Supabase Prode-argentina esperado.");
}
if (/^sb_publishable_/i.test(serviceKey)) {
  throw new Error("Se requiere una clave de servidor, nunca la publishable key.");
}
if (!/^sb_secret_/i.test(serviceKey)) {
  const tokenClaims = serviceKey.split(".")[1];
  let role;
  try {
    role = JSON.parse(Buffer.from(tokenClaims, "base64url").toString("utf8")).role;
  } catch {
    role = "";
  }
  if (role !== "service_role") throw new Error("La clave configurada no es service_role.");
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
}).schema("kiosco");
const firebaseApp = initializeApp(
  { credential: applicationDefault(), projectId: FIREBASE_PROJECT_ID },
  "kiosco-rollback",
);
const firestore = getFirestore(firebaseApp);

async function listarFilas(table) {
  const rows = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order("id")
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw Object.assign(new Error("No se pudo leer kiosco." + table), { code: error.code });
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

function aDocumentoFirestore(table, row) {
  const source = row.datos_origen && typeof row.datos_origen === "object"
    ? restaurarValorFirestore(row.datos_origen)
    : {};
  const numericFields = new Set(["monto", "precio", "cantidad"]);

  for (const field of CAMPOS_KIOSCO[table]) {
    const value = row[field];
    if (field === "fecha_creacion") {
      if (value === null || value === undefined) delete source[field];
      else source[field] = Timestamp.fromDate(new Date(value));
    } else if (value === null || value === undefined) {
      delete source[field];
    } else if (numericFields.has(field)) {
      const number = Number(value);
      if (!Number.isFinite(number)) throw new Error("Hay un importe/cantidad no válido en kiosco." + table + ".");
      source[field] = number;
    } else {
      source[field] = value;
    }
  }
  return source;
}

function restaurarValorFirestore(value) {
  if (Array.isArray(value)) return value.map(restaurarValorFirestore);
  if (!value || typeof value !== "object") return value;

  switch (value.__tipo) {
    case "firestore-timestamp":
      return Timestamp.fromDate(new Date(value.iso));
    case "firestore-bytes":
      return Buffer.from(value.base64, "base64");
    case "firestore-reference":
      return firestore.doc(value.path);
    case "firestore-geopoint":
      return new GeoPoint(value.latitude, value.longitude);
    default:
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, restaurarValorFirestore(item)]),
      );
  }
}

const plans = [];
for (const table of COLECCIONES_KIOSCO) {
  const rows = await listarFilas(table);
  const snapshot = await firestore.collection(table).get();
  const supabaseIds = new Set(rows.map((row) => row.id));
  const missing = snapshot.docs.filter((document) => !supabaseIds.has(document.id));
  plans.push({ table, rows, existingCount: snapshot.size, missing });
  process.stdout.write(
    table + ": Supabase=" + rows.length
      + ", Firestore=" + snapshot.size
      + ", por_reponer=" + rows.length
      + ", por_eliminar=" + missing.length + "\n",
  );
}

if (!apply) {
  await new Promise((resolve) => process.stdout.write(
    "DRY RUN: Firebase no fue modificado.\n"
      + "Para escribir requiere --apply; para borrar documentos ausentes, además --delete-missing.\n",
    resolve,
  ));
  process.exit(0);
}
if (!deleteMissing && plans.some((plan) => plan.missing.length)) {
  throw new Error("Hay documentos que no existen en Supabase. No se escribió nada; --delete-missing requiere aprobación explícita.");
}

for (const { table, rows, missing } of plans) {
  const writer = firestore.bulkWriter();
  const writes = [];
  for (const row of rows) {
    writes.push(writer.set(firestore.collection(table).doc(row.id), aDocumentoFirestore(table, row)));
  }
  await Promise.all(writes);
  await writer.close();

  if (deleteMissing) {
    const deleteWriter = firestore.bulkWriter();
    const deletes = missing.map((document) => deleteWriter.delete(document.ref));
    await Promise.all(deletes);
    await deleteWriter.close();
  }
}

process.stdout.write("Sincronización inversa completada. Firebase contiene el estado actual de kiosco.\n");
