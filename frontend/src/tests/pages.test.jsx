import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { today } from '../lib/dates';
import AbsencePage from '../pages/AbsencePage';
import AssignmentPage from '../pages/AssignmentPage';
import LoginPage from '../pages/LoginPage';
import ManagerReport from '../pages/ManagerReport';
import PlanningPage from '../pages/PlanningPage';
import ShiftsPage from '../pages/ShiftsPage';
import StaffPage from '../pages/StaffPage';
import { serve, show } from './server';

const day = today();
const person = (id, first_name, last_name) => ({ id, first_name, last_name, email: `${first_name}@hospi.ma`, roles: ['IDE'], hire_date: '2020-01-01', is_active: true });
const AMINA = person(1, 'Amina', 'Alaoui'), BILAL = person(2, 'Bilal', 'Berrada');
const shift = (id, service, assigned) => ({
  id, care_unit: id, care_unit_name: `Unité ${id}`, service_name: service, shift_type_name: 'Matin', is_night: false,
  start_datetime: `${day}T07:00:00Z`, end_datetime: `${day}T15:00:00Z`, min_staff: 2, assigned_count: assigned, required_certifications: [],
});

describe('connexion', () => {
  it('affiche le refus du serveur', async () => {
    serve({ 'POST /auth/login/': { status: 400, data: { detail: 'Identifiant ou mot de passe incorrect.' } } });
    show(<LoginPage/>);
    await userEvent.type(screen.getByLabelText(/identifiant/i), 'x');
    await userEvent.type(screen.getByLabelText(/mot de passe/i), 'y');
    await userEvent.click(screen.getByRole('button', { name: /se connecter/i }));
    expect(await screen.findByText(/incorrect/)).toBeVisible();
  });
});

describe('tableau de bord', () => {
  const row = (id, service, assigned, start = '07') => ({ id, service, unit: `${service} A`, is_night: false, start: `${day}T${start}:00:00`, hours: 8, assigned, min: 2 });
  const report = {
    scope: 'hospital', today: day, days: 7, services: ['Urgences', 'Cardiologie'],
    shifts: [row(1, 'Urgences', 2), row(2, 'Urgences', 1, '15'), row(3, 'Cardiologie', 2)],
    absences: [], staff: [], roles: [], certifications: [],
  };
  const kpi = (label) => screen.getByText(label, { selector: '.kpi-label' }).nextSibling.textContent;

  it('calcule les chiffres clés et se filtre par service', async () => {
    serve({ 'GET /report/': report });
    show(<ManagerReport/>);
    const service = await screen.findByLabelText('Service');
    expect([kpi('Gardes prévues'), kpi('Gardes à couvrir'), kpi('Places vides')]).toEqual(['3', '1', '1']);
    expect(kpi('Taux de couverture')).toMatch(/66,6/);
    await userEvent.selectOptions(service, 'Cardiologie');
    expect([kpi('Gardes prévues'), kpi('Gardes à couvrir')]).toEqual(['1', '0']);
    await userEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(kpi('Gardes prévues')).toBe('3');
  });

  it('se filtre en cliquant sur le graphique', async () => {
    serve({ 'GET /report/': report });
    show(<ManagerReport/>);
    await userEvent.click(await screen.findByRole('button', { name: /^Urgences : 2 gardes/ }));
    expect(kpi('Gardes prévues')).toBe('2');
    expect(screen.getByLabelText('Service')).toHaveValue('Urgences');
  });
});

describe('droits du cadre', () => {
  it('ne propose de retirer que les affectations de son service', async () => {
    const assignment = (id, service) => ({ id, staff_name: `Personne ${id}`, shift_info: { service, care_unit: 'U', start: `${day}T07:00`, end: `${day}T15:00`, type: 'Matin' } });
    const calls = serve({
      'GET /assignments/': [assignment(1, 'Cardiologie'), assignment(2, 'Urgences')],
      'GET /shifts/': [shift(1, 'Cardiologie', 1), shift(2, 'Urgences', 1)],
    });
    show(<AssignmentPage/>, { role: 'cadre' });
    const mine = (await screen.findByText('Personne 1')).closest('tr'), other = screen.getByText('Personne 2').closest('tr');
    expect(within(other).queryByRole('button', { name: 'Retirer' })).toBeNull();
    await waitFor(() => expect(within(screen.getByLabelText('Garde de la semaine')).getAllByRole('option')).toHaveLength(2));
    await userEvent.click(within(mine).getByRole('button', { name: 'Retirer' }));
    await waitFor(() => expect(calls.some(c => c.method === 'DELETE' && c.url === '/assignments/1/')).toBe(true));
  });

  it('ne supprime que les gardes de son service', async () => {
    serve({ 'GET /shifts/': [shift(1, 'Cardiologie', 2), shift(2, 'Urgences', 1)] });
    show(<ShiftsPage/>, { role: 'cadre', url: '/gardes?vue=liste&service=' });
    await screen.findByText('Unité 2');
    expect(screen.getAllByRole('button', { name: 'Suppr.' })).toHaveLength(1);
  });

  it('ne modifie que les absences de son équipe', async () => {
    const absence = (id, staff, staff_name) => ({ id, staff, staff_name, absence_type_name: 'Maladie', start_date: day, expected_end_date: day, is_planned: false });
    const calls = serve({
      'GET /staff/': [AMINA],
      'GET /absences/': [absence(1, 1, 'Amina Alaoui'), absence(2, 2, 'Bilal Berrada')],
    });
    show(<AbsencePage/>, { role: 'cadre' });
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Suppr.' })).toHaveLength(1));
    expect(calls.find(c => c.url === '/absences/').params).toEqual({ equipe: 1 });
  });
});

describe('formulaires', () => {
  it('déclare une absence puis signale les gardes en conflit', async () => {
    const calls = serve({
      'GET /staff/': [AMINA], 'GET /absence-types/': [{ id: 5, name: 'Maladie' }],
      'POST /absences/': { id: 7, staff_name: 'Amina Alaoui', conflicts: [{ assignment: 3, shift_info: 'Urgences 07:00' }] },
    });
    show(<AbsencePage/>);
    await userEvent.click(screen.getByRole('button', { name: /déclarer une absence/i }));
    await screen.findByRole('option', { name: 'Amina Alaoui' });
    await userEvent.selectOptions(screen.getByLabelText('Soignant'), '1');
    await userEvent.selectOptions(screen.getByLabelText("Type d'absence"), await screen.findByRole('option', { name: 'Maladie' }));
    await userEvent.type(screen.getByLabelText('Date de début'), '2027-01-04');
    await userEvent.type(screen.getByLabelText('Fin prévisionnelle'), '2027-01-05');
    await userEvent.click(screen.getByRole('button', { name: 'Déclarer' }));
    expect(await screen.findByText(/1 garde\(s\) déjà attribuée/)).toBeVisible();
    expect(calls.find(c => c.method === 'POST').data).toMatchObject({ staff: '1', absence_type: '5', start_date: '2027-01-04' });
  });

  it('garde la fenêtre ouverte et montre l\'erreur du serveur', async () => {
    serve({ 'GET /staff/': [AMINA, BILAL], 'PATCH /staff/1/': { status: 400, data: { email: ['Adresse déjà utilisée.'] } } });
    show(<StaffPage/>);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Modifier' }))[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Adresse déjà utilisée.');
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('enregistre la proposition de l\'auto-planning et liste les refus', async () => {
    const calls = serve({
      'POST /plannings/generate/': { score: 3.8, assignments_count: 1, unfilled_count: 1, preview: [{ staff_id: 1, shift_id: 2, staff_name: 'Amina Alaoui', shift_info: 'Urgences' }] },
      'POST /plannings/save/': { message: '1 affectation(s) enregistrée(s), 1 refusée(s).', rejected: [{ staff_name: 'Bilal Berrada', shift_info: 'SMUR', reasons: ['Repos insuffisant'] }] },
    });
    show(<PlanningPage/>);
    await userEvent.type(screen.getByLabelText('Date de début'), '2027-01-04');
    await userEvent.type(screen.getByLabelText('Date de fin'), '2027-01-10');
    await userEvent.click(screen.getByRole('button', { name: 'Générer le planning' }));
    await userEvent.click(await screen.findByRole('button', { name: /Enregistrer 1/ }));
    expect(await screen.findByText(/Repos insuffisant/)).toBeVisible();
    expect(calls.at(-1).data.assignments).toHaveLength(1);
  });
});
