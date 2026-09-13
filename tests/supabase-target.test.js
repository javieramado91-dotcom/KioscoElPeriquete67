import test from "node:test";
import assert from "node:assert/strict";
import {
  SUPABASE_PRODUCTION_PROJECT_REF,
  validarDestinoSupabase,
} from "../scripts/lib/supabase-target.mjs";

const stagingRef = "abcdefghijklmnopqrst";

test("el modo normal solo permite la referencia de producción", () => {
  assert.equal(
    validarDestinoSupabase({ url: `https://${SUPABASE_PRODUCTION_PROJECT_REF}.supabase.co` }),
    SUPABASE_PRODUCTION_PROJECT_REF,
  );
  assert.throws(
    () => validarDestinoSupabase({ url: `https://${stagingRef}.supabase.co` }),
    /modo normal solo permite/,
  );
});

test("staging requiere una referencia exacta distinta de producción", () => {
  assert.equal(
    validarDestinoSupabase({
      url: `https://${stagingRef}.supabase.co`,
      staging: true,
      refStaging: stagingRef,
    }),
    stagingRef,
  );
  assert.throws(
    () => validarDestinoSupabase({ url: `https://${stagingRef}.supabase.co`, staging: true }),
    /requiere SUPABASE_STAGING_PROJECT_REF/,
  );
  assert.throws(
    () => validarDestinoSupabase({
      url: `https://${SUPABASE_PRODUCTION_PROJECT_REF}.supabase.co`,
      staging: true,
      refStaging: SUPABASE_PRODUCTION_PROJECT_REF,
    }),
    /SUPABASE_STAGING_PROJECT_REF/,
  );
});

test("staging rechaza URL que no coincide con la referencia esperada", () => {
  assert.throws(
    () => validarDestinoSupabase({
      url: `https://${stagingRef}.supabase.co`,
      staging: true,
      refStaging: "zyxwvutsrqponmlkjihg",
    }),
    /no coincide exactamente/,
  );
});

test("rechaza URLs no HTTPS o dominios que no son Supabase", () => {
  assert.throws(
    () => validarDestinoSupabase({ url: `http://${SUPABASE_PRODUCTION_PROJECT_REF}.supabase.co` }),
    /debe usar HTTPS/,
  );
  assert.throws(
    () => validarDestinoSupabase({ url: "https://example.com" }),
    /endpoint oficial/,
  );
});
