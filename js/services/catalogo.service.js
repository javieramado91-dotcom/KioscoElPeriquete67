// =============================================================
//  SERVICIO DE CATÁLOGO (código de barras → datos del producto)
// -------------------------------------------------------------
//  Consulta bases públicas y GRATUITAS, sin clave: Open Food
//  Facts (alimentos y bebidas), Open Beauty Facts (perfumería)
//  y Open Products Facts (limpieza y otros).
//  Si el producto no está, devuelve null y se carga a mano.
//  Nunca trae precio: el precio lo pone siempre el negocio.
// =============================================================

const BASES = [
  { url: "https://world.openfoodfacts.org", rubro: "" },
  { url: "https://world.openbeautyfacts.org", rubro: "Perfumería e higiene" },
  { url: "https://world.openproductsfacts.org", rubro: "" },
];
const CAMPOS = "product_name,product_name_es,brands,quantity,categories_tags";
const ESPERA_MS = 6000;

// Categorías del catálogo → rubros del kiosco. Va de lo más específico a lo
// más general; si nada coincide, no se sugiere rubro.
const RUBRO_POR_CATEGORIA = [
  [/alcoholic-beverages|beers|wines|spirits/, "Bebidas alcohólicas"],
  [/frozen/, "Congelados"],
  [/biscuits|crackers|cookies/, "Galletitas"],
  [/breads|viennoiseries/, "Panadería"],
  [/snacks|candies|chocolates|confectioneries|chewing-gum/, "Golosinas y snacks"],
  [/hams|sausages|cold-cuts|cheeses|prepared-meats/, "Fiambres y quesos"],
  [/milks|yogurts|dairies|dairy-desserts|butters|creams/, "Lácteos"],
  [/waters|sodas|juices|soft-drinks|carbonated-drinks/, "Bebidas"],
  [/pastas|rices|flours|sugars|oils|canned|sauces|yerba|mates?$|teas|coffees|cereals|condiments|salts/, "Almacén"],
];

function rubroSugerido(categorias = []) {
  // "non-alcoholic-beverages" no tiene que caer en bebidas alcohólicas.
  const tags = categorias.filter((c) => !/non-alcoholic|plant-based-foods/.test(c));
  return RUBRO_POR_CATEGORIA.find(([patron]) => tags.some((c) => patron.test(c)))?.[1] || "";
}

async function consultar({ url, rubro }, codigo) {
  const r = await fetch(
    `${url}/api/v0/product/${encodeURIComponent(codigo)}.json?fields=${CAMPOS}`,
    { signal: AbortSignal.timeout(ESPERA_MS) },
  );
  const data = await r.json();
  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  const nombre = (p.product_name_es || p.product_name || "").trim();
  const marca = (p.brands || "").split(",")[0].trim();
  if (!nombre && !marca) return null;
  return {
    nombre,
    marca,
    detalle: (p.quantity || "").trim(),
    rubro: rubroSugerido(p.categories_tags) || rubro,
  };
}

/**
 * Busca un producto por su código de barras.
 * @returns {Promise<{nombre:string, marca:string, detalle:string, rubro:string}|null>}
 */
export async function buscarPorCodigoBarras(codigo) {
  if (!/^\d{8,14}$/.test(codigo || "")) return null; // códigos internos: no están
  // Se preguntan todas a la vez; vale la primera (en orden) que lo tenga.
  const consultas = BASES.map((base) => consultar(base, codigo).catch(() => null));
  for (const consulta of consultas) {
    const encontrado = await consulta;
    if (encontrado) return encontrado;
  }
  return null;
}
