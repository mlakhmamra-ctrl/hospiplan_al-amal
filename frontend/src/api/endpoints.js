import api from './client';

export const staffApi = {
  list:   (params) => api.get('/staff/', { params }),
  get:    (id)     => api.get(`/staff/${id}/`),
  create: (data)   => api.post('/staff/', data),
  update: (id, d)  => api.patch(`/staff/${id}/`, d),
  remove: (id)     => api.delete(`/staff/${id}/`),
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
  services:     () => api.get('/services/'),
  careUnits:    (p) => api.get('/care-units/', { params: p }),
  shiftTypes:   () => api.get('/shift-types/'),
  absenceTypes: () => api.get('/absence-types/'),
  certifs:      () => api.get('/certifications/'),
  assign:       (data) => api.post('/staff-certifications/', data),
  dashboard:    () => api.get('/dashboard/'),
};
