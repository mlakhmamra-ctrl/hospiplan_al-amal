/** Lignes d'une réponse de l'API, paginée ou non. */
export const rowsOf = (data) => data?.results ?? data ?? [];
export const personName = (s) => `${s.first_name} ${s.last_name}`;
export const matches = (text, search) => text.toLowerCase().includes(search.trim().toLowerCase());
