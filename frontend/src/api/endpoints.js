import api from './client';

export const authApi = {
  me:     ()     => api.get('/auth/me/'),
  login:  (data) => api.post('/auth/login/', data),
  logout: ()     => api.post('/auth/logout/'),
  changePassword: (data) => api.post('/auth/password/', data),
};

export const accountsApi = {
  list:   ()      => api.get('/accounts/'),
  create: (data)  => api.post('/accounts/', data),
  update: (id, d) => api.patch(`/accounts/${id}/`, d),
};

export const staffCertsApi = {
  list:   (params) => api.get('/staff-certifications/', { params: { page_size: 10000, ...params } }),
  create: (data)  => api.post('/staff-certifications/', data),
  update: (id, d) => api.patch(`/staff-certifications/${id}/`, d),
  remove: (id)    => api.delete(`/staff-certifications/${id}/`),
};

export const trainingsApi = {
  list:   ()      => api.get('/trainings/'),
  create: (data)  => api.post('/trainings/', data),
  update: (id, d) => api.patch(`/trainings/${id}/`, d),
  remove: (id)    => api.delete(`/trainings/${id}/`),
};

export const sessionsApi = {
  list:     ()            => api.get('/training-sessions/'),
  create:   (data)        => api.post('/training-sessions/', data),
  update:   (id, d)       => api.patch(`/training-sessions/${id}/`, d),
  cancel:   (id)          => api.post(`/training-sessions/${id}/cancel/`),
  complete: (id, present) => api.post(`/training-sessions/${id}/complete/`, { present }),
};

export const enrollmentsApi = {
  list:        (session) => api.get('/enrollments/', { params: { session } }),
  create:      (data)    => api.post('/enrollments/', data),
  remove:      (id)      => api.delete(`/enrollments/${id}/`),
  confirm:     (id)      => api.post(`/enrollments/${id}/confirm/`),
  refuse:      (id)      => api.post(`/enrollments/${id}/refuse/`),
  attestation: (id)      => api.get(`/enrollments/${id}/attestation/`),
};

export const staffApi = {
  list:   (params) => api.get('/staff/', { params }),
  get:    (id)     => api.get(`/staff/${id}/`),
  create: (data)   => api.post('/staff/', data),
  update: (id, d)  => api.patch(`/staff/${id}/`, d),
  remove: (id)     => api.delete(`/staff/${id}/`),
  addRole:     (data) => api.post('/staff-roles/', data),
  addContract: (data) => api.post('/contracts/', data),
  addService:  (data) => api.post('/service-assignments/', data),
};

export const planningApi = {
  generate: (data)        => api.post('/plannings/generate/', data),
  save:     (assignments) => api.post('/plannings/save/', { assignments }),
};

export const shiftsApi = {
  list:   (params) => api.get('/shifts/', { params }),
  get:    (id)     => api.get(`/shifts/${id}/`),
  create: (data)   => api.post('/shifts/', data),
  remove: (id)     => api.delete(`/shifts/${id}/`),
};

export const assignmentsApi = {
  list:   (params) => api.get('/assignments/', { params }),
  create: (data)   => api.post('/assignments/', data),
  remove: (id)     => api.delete(`/assignments/${id}/`),
};

export const absencesApi = {
  list:   (params) => api.get('/absences/', { params }),
  create: (data)   => api.post('/absences/', data),
  update: (id, d)  => api.patch(`/absences/${id}/`, d),
  remove: (id)     => api.delete(`/absences/${id}/`),
};

export const refApi = {
  roles:        () => api.get('/roles/'),
  contractTypes: () => api.get('/contract-types/'),
  services:     () => api.get('/services/'),
  careUnits:    (p) => api.get('/care-units/', { params: p }),
  shiftTypes:   () => api.get('/shift-types/'),
  absenceTypes: () => api.get('/absence-types/'),
  certifs:      () => api.get('/certifications/'),
  addCertif:    (name) => api.post('/certifications/', { name }),
  dashboard:    () => api.get('/dashboard/'),
  report:       (days) => api.get('/report/', { params: { days } }),
};
