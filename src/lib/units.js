/* Shared unit list and item/unit matching for donations and aid distribution. */

export const UNITS = [
  'pcs', 'house', 'kg', 'g', 'L', 'mL', 'sacks', 'bags', 'boxes', 'packs', 'bottles', 'cans',
  'sets', 'pairs', 'rolls', 'cartons', 'sachets', 'tubes', 'sheets', 'meters',
  'bundles', 'kits', 'dozen', 'gallons', 'vials', 'ampoules', 'tablets', 'capsules', 'PHP',
]

const OTHER = 'Other (specify)'

/* ── Unit that usually goes with an item (house → house, rice → kg, canned goods → cans …).
   First matching rule wins; otherwise fall back on the category. ── */
const UNIT_RULES = [
  [/\bhouse\b|housing|shelter kit|tent/, 'house'],
  [/^blood$|blood bag|blood transfusion|whole blood|packed red|platelets|plasma/, 'bags'],
  [/cash|pera/, 'PHP'],
  [/^canned |infant formula/, 'cans'],
  [/bottled water|hand sanitizer|shampoo|conditioner|body wash|peanut butter|cooking oil|soy sauce|vinegar/, 'bottles'],
  [/socks|sneakers|boots|sandals|shoes|slippers|crutches|^gloves/, 'pairs'],
  [/toilet paper|medical tape|duct tape|ropes|gauze/, 'rolls'],
  [/face masks|medical gloves|pain relievers|antacids|cold medicine|tampons|baby cereals|granola|crayons|markers|pencils|pens|shelf-stable milk/, 'boxes'],
  [/wipes|tissues|trash bags|pads|diapers|paper|batteries|crackers|powdered milk|rehydration|utensils|hand warmers|noodles/, 'packs'],
  [/\b(rice|pasta|oats|lentils|dried beans|flour|nuts|dried fruit|sugar|salt)\b/, 'kg'],
]

export function suggestUnit(category, item, customItem = '') {
  const name = String((item === OTHER ? customItem : item) || '').trim().toLowerCase()
  if (name) {
    for (const [pattern, unit] of UNIT_RULES) {
      if (pattern.test(name)) return unit
    }
  }
  return category === 'Food & Nutrition' ? 'kg' : 'pcs'
}

/* ── Unit families used to reject impossible combinations ── */
const UNIT_FAMILIES = {
  weight: ['kg', 'g', 'mg', 'kgs', 'kilo', 'kilos', 'gram', 'grams', 'kilogram', 'kilograms'],
  volume: ['l', 'ml', 'liter', 'liters', 'litre', 'litres', 'gallon', 'gallons', 'gal'],
  length: ['m', 'meter', 'meters', 'cm', 'ft', 'feet', 'in', 'inch', 'inches', 'yard', 'yards'],
  currency: ['php', '₱', 'peso', 'pesos'],
}

export function unitFamily(unit) {
  const u = String(unit || '').trim().toLowerCase()
  for (const [family, list] of Object.entries(UNIT_FAMILIES)) {
    if (list.includes(u)) return family
  }
  return 'count'
}

/**
 * True when the chosen unit cannot describe the item.
 *
 * - A discrete item (suggested unit is a count, e.g. house or pcs) cannot be
 *   measured in kg / L / mL / meters.
 * - Cash can only use a currency unit.
 * - A measured item may still be packed in count units (rice → sacks), but
 *   never in a different measurement (kg vs mL).
 */
export function unitMismatch(suggested, chosen) {
  if (!suggested || !chosen) return false
  const s = String(suggested).trim().toLowerCase()
  const c = String(chosen).trim().toLowerCase()

  // Some items have exactly one sensible unit: a house is not "pcs".
  if (s === 'house') return c !== 'house'

  const a = unitFamily(suggested)
  const b = unitFamily(chosen)
  if (a === b) return false
  if (a === 'count') return b !== 'count'
  if (a === 'currency') return b !== 'currency'
  return b !== 'count'
}
