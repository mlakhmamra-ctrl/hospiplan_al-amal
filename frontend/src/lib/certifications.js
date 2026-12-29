import { addDays, isoDay, parseDay } from './dates';

export const SOON_DAYS = 60;

/** État d'une certification : elle n'est plus valable le jour même de son expiration (règle du planning). */
export function certStatus({ expiration_date: end }, today = isoDay(new Date())) {
  if (!end) return 'valid';
  if (end <= today) return 'expired';
  return end <= isoDay(addDays(parseDay(today), SOON_DAYS)) ? 'soon' : 'valid';
}
