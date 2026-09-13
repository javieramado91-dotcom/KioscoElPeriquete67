import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/config.js";

function invocar() {
  const result = { headers: {}, statusCode: 0, body: null };
  const response = {
    setHeader(name, value) {
      result.headers[name] = value;
    },
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  handler({}, response);
  return result;
}

test("publica URL y publishable key configuradas", (t) => {
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  t.after(() => {
    if (oldUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = oldKey;
  });

  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_demo";
  const result = invocar();

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.body, {
    supabaseUrl: "https://example.supabase.co",
    publishableKey: "sb_publishable_demo",
  });
  assert.equal(result.headers["Cache-Control"], "no-store");
});

test("no publica una clave secreta", (t) => {
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  t.after(() => {
    if (oldUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = oldKey;
  });

  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_secret_never_expose";
  const result = invocar();

  assert.equal(result.statusCode, 503);
  assert.equal(result.body.error.includes("service_role"), false);
  assert.equal(JSON.stringify(result.body).includes("sb_secret_never_expose"), false);
});

test("también bloquea una clave JWT antigua con rol service_role", (t) => {
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  t.after(() => {
    if (oldUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = oldKey;
  });

  const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "header." + payload + ".signature";
  assert.equal(invocar().statusCode, 503);
});

test("rechaza URL insegura o configuración incompleta", (t) => {
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  t.after(() => {
    if (oldUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = oldKey;
  });

  process.env.SUPABASE_URL = "http://outside.example";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_demo";
  assert.equal(invocar().statusCode, 503);

  delete process.env.SUPABASE_URL;
  assert.equal(invocar().statusCode, 503);
});
