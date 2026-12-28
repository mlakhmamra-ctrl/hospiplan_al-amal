import axios from 'axios';
import { demoAdapter } from './demoAdapter';

// Erreurs de validation DRF : { champ: ["message"] }
const fieldErrors = (data) =>
  data && typeof data === 'object' ? Object.values(data).flat().filter(m => typeof m === 'string').join('\n') : '';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
  adapter: import.meta.env.VITE_DEMO_MODE === 'true' ? demoAdapter : undefined,
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const data = err.response?.data;
    const msg = data?.violations
      ? data.violations.join('\n')
      : [data?.message, data?.detail, data?.error].flat().find(Boolean) || fieldErrors(data) || 'Erreur réseau';
    if (err.response?.status === 401) window.dispatchEvent(new Event('auth:expired'));
    return Promise.reject({ status: err.response?.status, message: msg, raw: data });
  }
);

export default api;
