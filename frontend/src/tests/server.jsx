import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import api from '../api/client';
import { AuthContext } from '../hooks/useAuth';

const USERS = {
  admin: { username: 'admin', role: 'admin', staff: null, services: [] },
  cadre: { username: 'cadre', role: 'cadre', staff: 9, services: ['Cardiologie'] },
  soignant: { username: 'soignant', role: 'soignant', staff: 1, staff_name: 'Amina Alaoui', services: [] },
};

/**
 * Faux serveur : routes = { 'GET /staff/': données ou (requête) => données }.
 * Une route qui retourne { status, data } avec un statut d'erreur simule un refus.
 * Retourne la liste des requêtes reçues.
 */
export function serve(routes) {
  const calls = [];
  api.defaults.adapter = async (config) => {
    const request = {
      method: config.method.toUpperCase(), url: config.url, params: config.params || {},
      data: config.data ? JSON.parse(config.data) : null,
    };
    calls.push(request);
    const route = routes[`${request.method} ${request.url}`];
    const answer = typeof route === 'function' ? route(request) : route ?? [];
    if (answer?.status >= 400) throw Object.assign(new Error('HTTP'), { response: answer });
    return { data: structuredClone(answer), status: 200, headers: {}, config };
  };
  return calls;
}

export const show = (page, { role = 'admin', url = '/' } = {}) => render(
  <MemoryRouter initialEntries={[url]}>
    <AuthContext.Provider value={{ user: USERS[role], setUser: () => {} }}>{page}</AuthContext.Provider>
  </MemoryRouter>);
