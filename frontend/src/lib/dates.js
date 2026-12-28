// Les heures de garde sont celles de l'hôpital : on les lit telles quelles,
// sans les convertir dans le fuseau du navigateur.
export const wallDate = (value) => new Date(value.slice(0, 16));
export const isoDay = (d) => d.toLocaleDateString('sv-SE');   // AAAA-MM-JJ
export const parseDay = (iso) => new Date(`${iso}T12:00`);
export const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
export const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));

export const hour = (value) => value.slice(11, 16).replace(':00', ' h').replace(':', ' h ').replace(/^0/, '');
export const dayLabel = (d, options = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  d.toLocaleDateString('fr-FR', options);
export const dateTime = (value) => value
  ? `${wallDate(value).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${value.slice(11, 16)}` : '';

// Les trois temps de la journée, utilisés partout avec la même couleur
export const PERIODS = {
  morning:   { label: 'Matin',      hours: '7 h – 15 h',  icon: 'sunrise' },
  afternoon: { label: 'Après-midi', hours: '15 h – 23 h', icon: 'sun' },
  night:     { label: 'Nuit',       hours: '23 h – 7 h',  icon: 'moon' },
};
export const periodOfHour = (h) => (h >= 7 && h < 15 ? 'morning' : h >= 15 && h < 23 ? 'afternoon' : 'night');
export const periodOfShift = (s) => {
  if (s.is_night) return 'night';
  return Number((s.start_datetime || s.start).slice(11, 13)) < 12 ? 'morning' : 'afternoon';
};
