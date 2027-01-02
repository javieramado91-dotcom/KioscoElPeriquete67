// Lo que un almacén suele vender sin código de barras. Son solo nombres, para no
// escribirlos: aparecen en Precios y el precio lo pone siempre el kiosco.
// [rubro, por peso, nombres]

const LISTA = [
  ["Fiambres y quesos", true, "Jamón cocido, Paleta cocida, Jamón crudo, Salame, Mortadela, Salchichón primavera, Bondiola, Queso de máquina, Queso cremoso, Queso sardo, Queso rallado"],
  ["Panadería", true, "Pan, Bizcochitos, Pan rallado"],
  ["Panadería", false, "Medialuna, Factura, Prepizza, Torta frita"],
  ["Frutas y verduras", true, "Papa, Cebolla, Tomate, Zanahoria, Batata, Zapallo, Zapallito, Morrón, Lechuga, Banana, Manzana, Naranja, Mandarina, Limón"],
  ["Frutas y verduras", false, "Ajo, Atado de acelga, Atado de verdeo"],
  ["Golosinas y snacks", false, "Caramelo, Chicle, Chupetín, Turrón"],
  ["Golosinas y snacks", true, "Gomitas sueltas, Maní"],
  ["Almacén", false, "Huevo, Maple de huevos"],
  ["Otros", false, "Bolsa de hielo, Bolsa de carbón"],
];

export const COMUNES = LISTA.flatMap(([rubro, por_peso, nombres]) =>
  nombres.split(", ").map((nombre) => ({ nombre, rubro, por_peso })));
