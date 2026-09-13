import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const PROJECT_ID = "kioscoelperiquete67";
if (process.env.FIREBASE_PROJECT_ID !== PROJECT_ID) {
  throw new Error("Definí FIREBASE_PROJECT_ID=kioscoelperiquete67 antes de continuar.");
}

const app = initializeApp(
  { credential: applicationDefault(), projectId: PROJECT_ID },
  "kiosco-claims",
);
const firebaseAuth = getAuth(app);
const firestore = getFirestore(app);
const memberSnapshot = await firestore.collection("usuarios").get();
const memberUids = memberSnapshot.docs
  .filter((document) => document.data().activo !== false)
  .map((document) => document.id);

// Scope claim changes to active Kiosco profiles, not every account in Firebase.
// Resolve and validate the entire target set before changing any user's claims.
const users = await Promise.all(memberUids.map((uid) => firebaseAuth.getUser(uid)));
const conflicts = users.filter((user) => {
  const claims = user.customClaims ?? {};
  return (claims.app !== undefined && claims.app !== "kiosco")
    || (claims.role !== undefined && claims.role !== "authenticated");
});
if (conflicts.length) {
  throw new Error("Hay claims app/role incompatibles en perfiles activos de Kiosco; no se cambió ningún usuario.");
}

const pending = users.filter((user) =>
  user.customClaims?.role !== "authenticated" || user.customClaims?.app !== "kiosco",
);
if (!process.argv.includes("--apply")) {
  await new Promise((resolve) => process.stdout.write(
    "DRY RUN: " + memberSnapshot.size + " perfiles Firestore; " + users.length
      + " usuarios activos de Kiosco encontrados; " + pending.length + " requieren claims.\n"
      + "No se cambió Firebase. Revisá el resultado y luego usá --apply.\n",
    resolve,
  ));
  process.exit(0);
}

for (const user of pending) {
  await firebaseAuth.setCustomUserClaims(user.uid, {
    ...user.customClaims,
    role: "authenticated",
    app: "kiosco",
  });
}

process.stdout.write("Claims actualizados para " + pending.length + " usuarios de Kiosco.\n");
process.stdout.write("Cada usuario debe renovar su token (cerrar sesión y volver a entrar).\n");
