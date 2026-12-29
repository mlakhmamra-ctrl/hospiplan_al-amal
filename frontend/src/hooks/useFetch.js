import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Charge des données, à nouveau quand `key` change ou après `reload()`.
 * Une réponse dépassée par une demande plus récente est ignorée.
 */
export function useFetch(fetcher, key = '') {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({ request: null, data: null, error: null });
  const latest = useRef(fetcher);
  const request = `${key}/${version}`;

  useEffect(() => { latest.current = fetcher; });
  useEffect(() => {
    let ignore = false;
    latest.current().then(
      (r) => { if (!ignore) setState({ request, data: r.data, error: null }); },
      (e) => { if (!ignore) setState(s => ({ ...s, request, error: e.message || 'Erreur' })); },
    );
    return () => { ignore = true; };
  }, [request]);

  const reload = useCallback(() => setVersion(v => v + 1), []);
  const loading = state.request !== request;
  return { data: state.data, error: loading ? null : state.error, loading, reload };
}
