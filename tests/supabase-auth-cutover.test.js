import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (relativePath) => readFileSync(join(root, relativePath), "utf8");

test("el frontend autentica exclusivamente con Supabase", () => {
  const runtimeFiles = [
    "index.html",
    ...readdirSync(join(root, "pages"))
      .filter((name) => name.endsWith(".html"))
      .map((name) => `pages/${name}`),
    ...readdirSync(join(root, "js"), { recursive: true })
      .filter((name) => name.endsWith(".js"))
      .map((name) => `js/${name.replaceAll("\\\\", "/")}`),
  ];

  const runtime = runtimeFiles.map(read).join("\n");
  assert.doesNotMatch(runtime, /firebase(?:\/app|\/auth|-config)/i);
  assert.equal(existsSync(join(root, "js/firebase/firebase-config.js")), false);
});

test("el login y la recuperación usan Supabase Auth", () => {
  const auth = read("js/services/auth.service.js");
  const login = read("js/login.js");

  assert.match(auth, /supabase\.auth\.signInWithPassword/);
  assert.match(auth, /supabase\.auth\.resetPasswordForEmail/);
  assert.match(auth, /supabase\.auth\.updateUser/);
  assert.match(auth, /supabase\.auth\.onAuthStateChange/);
  assert.match(login, /pages\/restablecer-clave\.html/);
});

test("las migraciones finales retiran las guardas de Firebase", () => {
  const cutover = read("supabase/migrations/20260913034534_kiosco_supabase_auth_cutover.sql");
  const cleanup = read("supabase/migrations/20260913035418_kiosco_remove_firebase_auth_guards.sql");

  assert.match(cutover, /https:\/\/uxdnedasfycjuopplrdh\.supabase\.co\/auth\/v1/);
  assert.match(cutover, /auth\.users/);
  assert.match(cleanup, /RESET pgrst\.db_pre_request/);
  assert.match(cleanup, /DROP FUNCTION IF EXISTS kiosco_private\.es_token_firebase_kiosco/);
});
