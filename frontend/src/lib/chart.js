/** Graduations rondes de 0 jusqu'à au moins `max`. */
export function ticksFor(max) {
  const size = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  const step = [0.5, 1, 2, 2.5, 5].map(k => k * size).find(s => s >= 1 && max / s <= 4) || size * 5;
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}

/** Coupe un nom trop long en deux lignes, entre deux mots. */
export function wrapLabel(text, max = 14) {
  const words = text.split(' ');
  if (text.length <= max || words.length < 2) return [text];
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  const width = (lines) => Math.max(...lines.map(l => l.length));
  return cuts.reduce((best, c) => (width(c) < width(best) ? c : best));
}

/** Écarte les étiquettes d'un même côté de l'anneau pour qu'elles ne se chevauchent pas. */
export function spreadLabels(labels, gap, top, bottom) {
  const sorted = [...labels].sort((a, b) => a.y - b.y);
  sorted.forEach((l, i) => { l.y = Math.max(l.y, i ? sorted[i - 1].y + gap : top); });
  for (let i = sorted.length - 1, limit = bottom; i >= 0; i--, limit = sorted[i + 1].y - gap) sorted[i].y = Math.min(sorted[i].y, limit);
  return sorted;
}
