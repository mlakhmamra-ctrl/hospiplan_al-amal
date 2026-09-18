const services = [
  ['Urgences', 3], ['Cardiologie', 2], ['Pédiatrie', 2], ['Maternité', 2], ['Réanimation', 3], ['Médecine Générale', 1],
].map(([name, criticality_level], index) => ({ id: index + 1, name, criticality_level, bed_capacity: 24 + index * 4, manager: null }));
const roles = ['Médecin', 'IDE', 'Aide-Soignant', 'Sage-Femme', 'Cadre de Santé'].map((name, index) => ({ id: index + 1, name }));
const contractTypes = [{ id: 1, name: 'CDI', max_hours_per_week: 44, leave_days_per_year: 25, night_shift_allowed: true }];
const certifications = ['Urgences vitales', 'Réanimation', 'Pédiatrie avancée', 'Hygiène hospitalière'].map((name, index) => ({ id: index + 1, name }));
const absenceTypes = ['Congé annuel', 'Maladie', 'Formation', 'Congé maternité'].map((name, index) => ({ id: index + 1, name, impacts_quota: true }));
const careUnits = [[1, 'Urgences Adultes'], [2, 'Hospitalisation Cardiologie'], [3, 'Pédiatrie générale'], [4, 'Maternité'], [5, 'Soins intensifs'], [6, 'Médecine interne']].map(([service, name], index) => ({ id: index + 1, service, service_name: services[service - 1].name, name }));
const shiftTypes = [{ id: 1, name: 'Jour', duration_hours: 12, night_shift: false }, { id: 2, name: 'Nuit', duration_hours: 12, night_shift: true }].map(x => ({ ...x, extra_pay_percent: 0, weekend_shift: false, on_call: false, rest_hours_required: 11 }));
let staff = [['Fatima', 'El Amrani', 'Médecin', 'Urgences'], ['Karim', 'Tazi', 'IDE', 'Réanimation'], ['Hind', 'Moussaoui', 'IDE', 'Cardiologie'], ['Yassine', 'Alaoui', 'Aide-Soignant', 'Urgences'], ['Nawal', 'Ezzoubeir', 'Sage-Femme', 'Maternité'], ['Omar', 'Alaoui', 'Médecin', 'Pédiatrie'], ['Salma', 'Bennani', 'IDE', 'Médecine Générale'], ['Mehdi', 'Filali', 'Cadre de Santé', 'Urgences']].map(([first_name, last_name, role, service], index) => ({ id: index + 1, first_name, last_name, email: `${first_name}.${last_name}`.toLowerCase() + '@al-amal.ma', phone: '06 00 00 00 00', is_active: true, hire_date: `202${index % 4}-0${(index % 8) + 1}-15`, roles: [role], service, active_contract: { type: 'CDI', workload_percent: 100 } }));
let shifts = [[1, 1, '2026-09-21T07:00:00', '2026-09-21T19:00:00', 4, 4], [1, 2, '2026-09-21T19:00:00', '2026-09-22T07:00:00', 3, 2], [2, 1, '2026-09-22T07:00:00', '2026-09-22T19:00:00', 3, 3], [5, 2, '2026-09-22T19:00:00', '2026-09-23T07:00:00', 4, 3]].map(([care_unit, shift_type, start_datetime, end_datetime, min_staff, assigned_count], index) => ({ id: index + 1, care_unit, care_unit_name: careUnits[care_unit - 1].name, service_name: careUnits[care_unit - 1].service_name, shift_type, shift_type_name: shiftTypes[shift_type - 1].name, is_night: shiftTypes[shift_type - 1].night_shift, is_weekend: false, start_datetime, end_datetime, min_staff, max_staff: null, assigned_count, required_certifications: [] }));
let assignments = [[1, 1], [1, 4], [2, 2], [3, 3]].map(([shift, person], index) => ({ id: index + 1, shift, staff: person, staff_name: `${staff[person - 1].first_name} ${staff[person - 1].last_name}`, shift_info: { care_unit: shifts[shift - 1].care_unit_name, service: shifts[shift - 1].service_name, start: shifts[shift - 1].start_datetime, end: shifts[shift - 1].end_datetime, type: shifts[shift - 1].shift_type_name }, assigned_at: '2026-09-18T10:00:00Z' }));
let absences = [[3, 2, '2026-09-16', '2026-09-22', false], [7, 1, '2026-09-21', '2026-09-28', true], [5, 4, '2026-10-02', '2026-10-16', true]].map(([person, absence_type, start_date, expected_end_date, is_planned], index) => ({ id: index + 1, staff: person, staff_name: `${staff[person - 1].first_name} ${staff[person - 1].last_name}`, absence_type, absence_type_name: absenceTypes[absence_type - 1].name, start_date, expected_end_date, actual_end_date: null, is_planned }));
let staffCertifications = [[1, 1, '2025-04-15', '2028-04-15'], [2, 2, '2025-06-20', '2028-06-20'], [5, 4, '2025-01-10', '2027-01-10']].map(([person, certification, obtained_date, expiration_date], index) => ({ id: index + 1, staff: person, staff_name: `${staff[person - 1].first_name} ${staff[person - 1].last_name}`, certification, certification_name: certifications[certification - 1].name, obtained_date, expiration_date }));
const pathOf = url => (url || '').replace(/^.*\/api/, '').split('?')[0];
const dataFor = path => {
  if (path.startsWith('/dashboard')) return { total_staff_actif: staff.filter(s => s.is_active).length, absents_aujourd_hui: 2, gardes_cette_semaine: 24, gardes_non_couvertes_7j: 4, services };
  if (path.startsWith('/staff-certifications')) return staffCertifications;
  if (path.startsWith('/staff')) return staff;
  if (path.startsWith('/shifts')) return shifts;
  if (path.startsWith('/assignments')) return assignments;
  if (path.startsWith('/absences')) return absences;
  if (path.startsWith('/roles')) return roles;
  if (path.startsWith('/contract-types')) return contractTypes;
  if (path.startsWith('/certifications')) return certifications;
  if (path.startsWith('/services')) return services;
  if (path.startsWith('/care-units')) return careUnits;
  if (path.startsWith('/shift-types')) return shiftTypes;
  if (path.startsWith('/absence-types')) return absenceTypes;
  return [];
};
export async function demoAdapter(config) {
  const path = pathOf(config.url); const method = (config.method || 'get').toLowerCase(); const data = typeof config.data === 'string' ? JSON.parse(config.data) : (config.data || {}); let response;
  if (method === 'post' && path.startsWith('/plannings/generate')) response = { score: 18.4, assignments_count: 4, preview: shifts.map((shift, index) => ({ staff_name: `${staff[index].first_name} ${staff[index].last_name}`, shift_info: `${shift.service_name} · ${shift.care_unit_name} · ${shift.shift_type_name}` })) };
  else if (method === 'post' && path.startsWith('/plannings/save')) response = { message: 'Démo : planning validé pour cette session.' };
  else if (method === 'post') { const list = path.startsWith('/staff-certifications') ? staffCertifications : path.startsWith('/staff') ? staff : path.startsWith('/shifts') ? shifts : path.startsWith('/assignments') ? assignments : path.startsWith('/absences') ? absences : null; response = { ...data, id: Date.now() }; if (list) { list.push(response); } }
  else if (method === 'delete') { const list = path.startsWith('/staff') ? staff : path.startsWith('/shifts') ? shifts : path.startsWith('/assignments') ? assignments : absences; const id = Number(path.match(/\/(\d+)\/?$/)?.[1]); const index = list.findIndex(x => x.id === id); if (index >= 0) list.splice(index, 1); response = null; }
  else if (method === 'patch') { const list = path.startsWith('/staff') ? staff : absences; const item = list.find(x => x.id === Number(path.match(/\/(\d+)\/?$/)?.[1])); response = Object.assign(item || {}, data); }
  else response = dataFor(path);
  return { data: response, status: 200, statusText: 'OK', headers: {}, config };
}
