import { useState } from 'react';

/** Valeurs d'un formulaire. `bind('nom')` relie un champ, `bind('actif', 'checked')` une case à cocher. */
export function useForm(initial) {
  const [form, setForm] = useState(initial);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const bind = (key, prop = 'value') => ({ [prop]: form[key], onChange: (e) => set(key, e.target[prop]) });
  return { form, set, bind };
}
