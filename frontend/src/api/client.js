import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const data = err.response?.data;
    const msg = data?.violations
      ? data.violations.join('\n')
      : data?.detail || data?.error || 'Erreur réseau';
    return Promise.reject({ status: err.response?.status, message: msg, raw: data });
  }
);

export default api;
