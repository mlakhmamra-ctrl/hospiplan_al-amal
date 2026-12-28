import { addDays, isoDay, mondayOf, parseDay, periodOfShift } from './dates';

export const sum = (rows, value) => rows.reduce((n, r) => n + value(r), 0);
export const isShort = (s) => s.assigned < s.min;
export const people = (n) => `${n} personne${n > 1 ? 's' : ''}`;
/** Humeur des dessins : 0 tout va bien, 1 il manque un peu de monde, 2 il en manque beaucoup. */
export const moodOf = (missing) => (missing === 0 ? 0 : missing < 3 ? 1 : 2);
export const number = (n, digits = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: digits });

export const groupBy = (rows, key) => {
  const groups = new Map();
  for (const r of rows) { const k = key(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  return groups;
};

/** Jours de la période, ou semaines au-delà d'un mois. */
export function bucketsOf(today, days) {
  const byWeek = days > 31, start = parseDay(today), all = new Map();
  for (let i = 0; i < days; i++) {
    const day = isoDay(addDays(start, i)), key = byWeek ? isoDay(mondayOf(parseDay(day))) : day;
    if (!all.has(key)) all.set(key, { key, days: [] });
    all.get(key).days.push(day);
  }
  const list = [...all.values()];
  const bucketOf = new Map(list.flatMap(b => b.days.map(d => [d, b.key])));
  return { byWeek, list, of: (day) => bucketOf.get(day) };
}

export const prepare = (shifts, buckets) => shifts.map(s => {
  const day = s.start.slice(0, 10);
  return { ...s, day, period: periodOfShift(s), bucket: buckets.of(day) };
});

/**
 * Filtres croisés : chaque visuel suit les filtres des autres mais pas le sien,
 * pour garder toutes ses barres visibles et mettre la sélection en évidence.
 */
export const applyFilters = (rows, filters, except) => rows.filter(r =>
  Object.entries(filters).every(([k, v]) => v == null || k === except || r[k] === v));
