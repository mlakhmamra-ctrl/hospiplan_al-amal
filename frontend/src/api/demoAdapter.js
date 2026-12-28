const services = [
  ['Urgences', 3], ['Cardiologie', 2], ['Pédiatrie', 2], ['Maternité', 2], ['Réanimation', 3], ['Médecine Générale', 1],
].map(([name, criticality_level], index) => ({ id: index + 1, name, criticality_level, bed_capacity: 24 + index * 4, manager: null }));
const roles = ['Médecin', 'IDE', 'Aide-Soignant', 'Sage-Femme', 'Cadre de Santé'].map((name, index) => ({ id: index + 1, name }));
const contractTypes = [{ id: 1, name: 'CDI', max_hours_per_week: 44, leave_days_per_year: 25, night_shift_allowed: true }];
const certifications = ['Urgences vitales', 'Réanimation', 'Pédiatrie avancée', 'Hygiène hospitalière'].map((name, index) => ({ id: index + 1, name }));
const absenceTypes = ['Congé annuel', 'Maladie', 'Formation', 'Congé maternité'].map((name, index) => ({ id: index + 1, name, impacts_quota: true }));
const careUnits = [[1, 'Urgences Adultes'], [2, 'Hospitalisation Cardiologie'], [3, 'Pédiatrie générale'], [4, 'Maternité'], [5, 'Soins intensifs'], [6, 'Médecine interne']].map(([service, name], index) => ({ id: index + 1, service, service_name: services[service - 1].name, name }));
const shiftTypes = [{ id: 1, name: 'Jour', duration_hours: 12, night_shift: false }, { id: 2, name: 'Nuit', duration_hours: 12, night_shift: true }].map(x => ({ ...x, extra_pay_percent: 0, weekend_shift: false, on_call: false, rest_hours_required: 11 }));
const originalStaff = [
  ['Fatima', 'El Amrani', 'f.elamrani@hospi.ma', '0661001001', '2015-03-01', 'Médecin'],
  ['Youssef', 'Benali', 'y.benali@hospi.ma', '0661001002', '2018-06-15', 'Médecin'],
  ['Nadia', 'Cherkaoui', 'n.cherkaoui@hospi.ma', '0661001003', '2017-09-01', 'IDE'],
  ['Karim', 'Tazi', 'k.tazi@hospi.ma', '0661001004', '2020-01-10', 'IDE'],
  ['Hind', 'Moussaoui', 'h.moussaoui@hospi.ma', '0661001005', '2019-04-22', 'IDE'],
  ['Omar', 'Alaoui', 'o.alaoui@hospi.ma', '0661001006', '2016-11-05', 'Médecin'],
  ['Samira', 'Rachidi', 's.rachidi@hospi.ma', '0661001007', '2021-02-01', 'Aide-Soignant'],
  ['Mehdi', 'Filali', 'm.filali@hospi.ma', '0661001008', '2014-07-01', 'Médecin'],
  ['Zineb', 'Lahlou', 'z.lahlou@hospi.ma', '0661001009', '2022-09-15', 'Aide-Soignant'],
  ['Rachid', 'Benhaddou', 'r.benhaddou@hospi.ma', '0661001010', '2013-01-20', 'Médecin'],
  ['Asmaa', 'Kettani', 'a.kettani@hospi.ma', '0661001011', '2020-05-10', 'Sage-Femme'],
  ['Said', 'Idrissi', 's.idrissi@hospi.ma', '0661001012', '2010-03-01', 'IDE'],
  ['Loubna', 'Zeroual', 'l.zeroual@hospi.ma', '0661001013', '2023-01-15', 'IDE'],
  ['Amine', 'Sabir', 'a.sabir@hospi.ma', '0661001014', '2019-08-01', 'IDE'],
  ['Houda', 'Mansouri', 'h.mansouri@hospi.ma', '0661001015', '2017-12-01', 'Sage-Femme'],
  ['Tariq', 'El Fassi', 't.elfassi@hospi.ma', '0661001016', '2018-03-01', 'Médecin'],
  ['Malika', 'Bouazza', 'm.bouazza@hospi.ma', '0661001017', '2015-06-01', 'IDE'],
  ['Hassan', 'Raji', 'h.raji@hospi.ma', '0661001018', '2021-11-01', 'Aide-Soignant'],
  ['Nawal', 'Ezzoubeir', 'n.ezzoubeir@hospi.ma', '0661001019', '2016-04-01', 'IDE'],
  ['Soufiane', 'Amhaouch', 's.amhaouch@hospi.ma', '0661001020', '2022-06-01', 'IDE'],
];
const firstNames = ['Mohamed', 'Khadija', 'Hamza', 'Salma', 'Yassine', 'Imane', 'Driss', 'Leila', 'Bilal', 'Ghita'];
const lastNames = ['Bennani', 'Berrada', 'Chafik', 'Daoudi', 'Ouazzani', 'Guessous', 'Hajji', 'Jabri', 'Kabbaj', 'Lamrani', 'Mernissi', 'Naciri', 'Ouali', 'Rahmouni', 'Sebti', 'Skalli'];
const bulkRoles = ['Médecin', 'Médecin', 'Médecin', 'IDE', 'IDE', 'IDE', 'IDE', 'Aide-Soignant', 'Aide-Soignant', 'Sage-Femme'];
let staff = [
  ...originalStaff.map(([first_name, last_name, email, phone, hire_date, role], index) => ({ id: index + 1, first_name, last_name, email, phone, is_active: index !== 11, hire_date, roles: index === 7 ? ['Médecin', 'Cadre de Santé'] : [role], service: services[index % services.length].name, active_contract: { type: 'CDI', workload_percent: 100 } })),
  ...Array.from({ length: 160 }, (_, index) => {
    const id = index + 21; const group = id % 10;
    return { id, first_name: firstNames[index % 10], last_name: lastNames[Math.floor(index / 10)], email: `soignant${id}@hospi.ma`, phone: `066${String(id).padStart(7, '0')}`, is_active: id % 20 !== 0, hire_date: `${2016 + (id % 10)}-${String((id % 12) + 1).padStart(2, '0')}-15`, roles: [bulkRoles[group]], service: services[id % services.length].name, active_contract: { type: 'CDI', workload_percent: 100 } };
  }),
];
// Gardes de la semaine en cours et de la suivante, pour que la démo soit toujours à jour
const day = (n) => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + n); return d.toLocaleDateString('sv-SE'); };
let shifts = Array.from({ length: 14 }).flatMap((_, n) => careUnits.flatMap((unit, u) => shiftTypes.map((type, t) => ({
  id: n * 12 + u * 2 + t + 1, care_unit: unit.id, care_unit_name: unit.name, service_name: unit.service_name,
  shift_type: type.id, shift_type_name: type.name, is_night: type.night_shift, is_weekend: false,
  start_datetime: `${day(n)}T${t ? '19' : '07'}:00:00`, end_datetime: `${day(n + t)}T${t ? '07' : '19'}:00:00`,
  min_staff: 3 - t, max_staff: null, assigned_count: (n + u + t) % 5 === 0 ? 1 : 3 - t, required_certifications: [],
}))));
let assignments = [[1, 1], [1, 4], [2, 2], [3, 3]].map(([shift, person], index) => ({ id: index + 1, shift, staff: person, staff_name: `${staff[person - 1].first_name} ${staff[person - 1].last_name}`, shift_info: { care_unit: shifts[shift - 1].care_unit_name, service: shifts[shift - 1].service_name, start: shifts[shift - 1].start_datetime, end: shifts[shift - 1].end_datetime, type: shifts[shift - 1].shift_type_name }, assigned_at: '2026-09-18T10:00:00Z' }));
let absences = [[3, 2, '2026-09-16', '2026-09-22', false], [7, 1, '2026-09-21', '2026-09-28', true], [5, 4, '2026-10-02', '2026-10-16', true]].map(([person, absence_type, start_date, expected_end_date, is_planned], index) => ({ id: index + 1, staff: person, staff_name: `${staff[person - 1].first_name} ${staff[person - 1].last_name}`, absence_type, absence_type_name: absenceTypes[absence_type - 1].name, start_date, expected_end_date, actual_end_date: null, is_planned }));
let staffCertifications = [[1, 1, '2025-04-15', '2028-04-15'], [2, 2, '2025-06-20', '2028-06-20'], [5, 4, '2025-01-10', '2027-01-10']].map(([person, certification, obtained_date, expiration_date], index) => ({ id: index + 1, staff: person, staff_name: `${staff[person - 1].first_name} ${staff[person - 1].last_name}`, certification, certification_name: certifications[certification - 1].name, obtained_date, expiration_date }));
const listFor = path => path.startsWith('/staff-certifications') ? staffCertifications : path.startsWith('/staff/') ? staff : path.startsWith('/shifts') ? shifts : path.startsWith('/assignments') ? assignments : path.startsWith('/absences') ? absences : path.startsWith('/certifications') ? certifications : null;
const withNames = (path, row) => {
  const person = staff.find(s => s.id === Number(row.staff));
  if (!person || !path.startsWith('/staff-certifications')) return row;
  return { ...row, staff_name: `${person.first_name} ${person.last_name}`, certification_name: certifications.find(c => c.id === Number(row.certification))?.name };
};
const dashboard = () => {
  const start = new Date(), iso = (n) => { const d = new Date(start); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const on = (d) => shifts.filter(s => s.start_datetime.startsWith(d));
  const short = (s) => s.assigned_count < s.min_staff;
  const coverage = Array.from({ length: 7 }, (_, n) => ({ date: iso(n), total: on(iso(n)).length, uncovered: on(iso(n)).filter(short).length }));
  const uncovered = coverage.flatMap(c => on(c.date).filter(short)).map(s => ({ id: s.id, service: s.service_name, care_unit: s.care_unit_name, shift_type: s.shift_type_name, is_night: s.is_night, start: s.start_datetime, missing: s.min_staff - s.assigned_count }));
  const clock = `${iso(0)}T${start.toTimeString().slice(0, 5)}`;
  const duty_day = iso(start.getHours() < 7 ? -1 : 0);
  const today_shifts = on(duty_day)
    .map(s => ({ id: s.id, service: s.service_name, care_unit: s.care_unit_name, shift_type: s.shift_type_name, is_night: s.is_night, start: s.start_datetime, end: s.end_datetime, assigned: s.assigned_count, min_staff: s.min_staff }));
  return {
    today: iso(0), total_staff_actif: staff.filter(s => s.is_active).length, absents_aujourd_hui: 2,
    gardes_cette_semaine: coverage.reduce((n, c) => n + c.total, 0), gardes_non_couvertes_7j: uncovered.length,
    scope: 'hospital', absent_staff: [], coverage, uncovered: uncovered.slice(0, 6), training_requests: 0,
    services: services.map(s => {
      const rows = coverage.flatMap(c => on(c.date)).filter(x => x.service_name === s.name);
      return { ...s, total: rows.length, uncovered: rows.filter(short).length };
    }),
    duty_day, today_shifts, on_duty: today_shifts.filter(s => s.start.slice(0, 16) <= clock && s.end.slice(0, 16) > clock).reduce((n, s) => n + s.assigned, 0),
    certifications_expired: staffCertifications.filter(c => c.expiration_date && c.expiration_date <= iso(0)).length,
    certifications_soon: staffCertifications.filter(c => c.expiration_date > iso(0) && c.expiration_date <= iso(60)).length,
  };
};
const report = (days) => {
  const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const active = staff.filter(s => s.is_active), serviceOf = (id) => staff.find(s => s.id === id)?.service || null;
  const tally = (rows, key) => Object.values(rows.reduce((all, r) => { const k = JSON.stringify(key(r)); (all[k] ??= { ...key(r), count: 0 }).count += 1; return all; }, {}));
  const state = (end) => (!end || end > iso(60) ? 'valid' : end > iso(0) ? 'soon' : 'expired');
  return {
    scope: 'hospital', today: iso(0), days, services: services.map(s => s.name),
    shifts: shifts.filter(s => s.start_datetime.slice(0, 10) >= iso(0) && s.start_datetime.slice(0, 10) < iso(days))
      .map(s => ({ id: s.id, service: s.service_name, unit: s.care_unit_name, is_night: s.is_night, start: s.start_datetime, hours: 12, assigned: s.assigned_count, min: s.min_staff })),
    absences: absences.map(a => ({ id: a.id, staff: a.staff, name: a.staff_name, service: serviceOf(a.staff), type: a.absence_type_name, start: a.start_date, end: a.actual_end_date || a.expected_end_date })).filter(a => a.end >= iso(0) && a.start < iso(days)),
    staff: tally(active, s => ({ service: s.service })),
    roles: tally(active.flatMap(s => s.roles.map(role => ({ service: s.service, role }))), r => ({ service: r.service, role: r.role })),
    certifications: tally(staffCertifications, c => ({ service: serviceOf(c.staff), state: state(c.expiration_date) })),
  };
};
const pathOf = url => (url || '').replace(/^.*\/api/, '').split('?')[0];
const dataFor = (path, params) => {
  if (path.startsWith('/auth/me')) return { user: { username: 'Démo', role: 'admin', staff: null, staff_name: null } };
  if (path.startsWith('/report')) return report(params?.days || 7);
  if (path.startsWith('/dashboard')) return dashboard();
  if (path.startsWith('/staff-certifications')) return staffCertifications;
  if (path.startsWith('/staff')) return staff;
  if (/^\/shifts\/\d+\/candidates/.test(path)) {
    const shift = shifts.find(s => s.id === Number(path.split('/')[2]));
    const taken = assignments.filter(a => a.shift === shift.id).map(a => a.staff);
    return staff.filter(s => s.is_active && s.service === shift.service_name && !taken.includes(s.id)).slice(0, 6)
      .map(s => ({ id: s.id, name: `${s.first_name} ${s.last_name}`, role: s.roles[0] }));
  }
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
  else if (method === 'post') { const list = listFor(path); response = withNames(path, { ...data, id: Date.now() }); if (list) { list.push(response); } if (path.startsWith('/assignments')) { const s = shifts.find(x => x.id === Number(data.shift)); if (s) s.assigned_count += 1; } }
  else if (method === 'delete') { const list = listFor(path) || []; const id = Number(path.match(/\/(\d+)\/?$/)?.[1]); const index = list.findIndex(x => x.id === id); if (index >= 0) list.splice(index, 1); response = null; }
  else if (method === 'patch') { const list = listFor(path) || []; const item = list.find(x => x.id === Number(path.match(/\/(\d+)\/?$/)?.[1])); response = Object.assign(item || {}, data); }
  else response = structuredClone(dataFor(path, config.params));   // copie : React ignore un tableau modifié sur place
  return { data: response, status: 200, statusText: 'OK', headers: {}, config };
}
