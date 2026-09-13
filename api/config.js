function getPublicConfig() {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!supabaseUrl || !publishableKey) return null;
  if (pareceClavePrivilegiada(publishableKey)) return null;

  try {
    const parsed = new URL(supabaseUrl);
    const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) {
      return null;
    }
  } catch {
    return null;
  }

  // These are public client settings, never a service/secret key.
  return { supabaseUrl, publishableKey };
}

function pareceClavePrivilegiada(key) {
  if (/^sb_secret_/i.test(key) || /service_role/i.test(key)) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return claims.role === "service_role";
  } catch {
    return false;
  }
}

export default function handler(_request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");

  const config = getPublicConfig();
  if (!config) {
    return response.status(503).json({
      error: "Falta configurar SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY.",
    });
  }

  return response.status(200).json(config);
};
