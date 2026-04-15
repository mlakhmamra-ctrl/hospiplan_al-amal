from django.urls import path
from . import views

urlpatterns = [
    path('dashboard/',          views.dashboard,                            name='dashboard'),
    path('staff/',              views.StaffListCreate.as_view(),            name='staff-list'),
    path('staff/<int:pk>/',     views.StaffRetrieveUpdateDestroy.as_view(), name='staff-detail'),
    path('shifts/',             views.ShiftListCreate.as_view(),            name='shift-list'),
    path('shifts/<int:pk>/',    views.ShiftRetrieveUpdateDestroy.as_view(), name='shift-detail'),
    path('assignments/',        views.ShiftAssignmentListCreate.as_view(),  name='assignment-list'),
    path('assignments/<int:pk>/',views.ShiftAssignmentDestroy.as_view(),   name='assignment-detail'),
    path('absences/',           views.AbsenceListCreate.as_view(),          name='absence-list'),
    path('absences/<int:pk>/',  views.AbsenceRetrieveUpdateDestroy.as_view(),name='absence-detail'),
    path('roles/',              views.RoleList.as_view(),                   name='role-list'),
    path('contract-types/',     views.ContractTypeList.as_view(),           name='contracttype-list'),
    path('certifications/',     views.CertificationList.as_view(),          name='certification-list'),
    path('services/',           views.ServiceList.as_view(),                name='service-list'),
    path('care-units/',         views.CareUnitList.as_view(),               name='careunit-list'),
    path('shift-types/',        views.ShiftTypeList.as_view(),              name='shifttype-list'),
    path('absence-types/',      views.AbsenceTypeList.as_view(),            name='absencetype-list'),
    path('rules/',              views.RuleList.as_view(),                   name='rule-list'),
    # Nouveaux endpoints pour la création de soignants complets
    path('staff-roles/',        views.StaffRoleCreate.as_view(),            name='staffrole-create'),
    path('contracts/',          views.ContractCreate.as_view(),             name='contract-create'),
    path('staff-certifications/',views.StaffCertificationListCreate.as_view(),name='staffcert-list'),
    path('service-assignments/',views.ServiceAssignmentCreate.as_view(),    name='serviceassignment-create'),
    path('plannings/generate/', views.PlanningGenerateView.as_view(),       name='planning-generate'),
    path('plannings/save/',     views.PlanningSaveView.as_view(),           name='planning-save'),
    ]

