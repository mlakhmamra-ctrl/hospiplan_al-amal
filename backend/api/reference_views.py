"""Listes de référence utilisées par les formulaires."""
from rest_framework import generics

from .models import (
    AbsenceType,
    CareUnit,
    Certification,
    ContractType,
    Role,
    Rule,
    Service,
    ShiftType,
)
from .permissions import MANAGERS
from .serializers import (
    AbsenceTypeSerializer,
    CareUnitSerializer,
    CertificationSerializer,
    ContractTypeSerializer,
    RoleSerializer,
    RuleSerializer,
    ServiceSerializer,
    ShiftTypeSerializer,
)


class RoleList(generics.ListAPIView):
    queryset = Role.objects.all()
    serializer_class = RoleSerializer


class ContractTypeList(generics.ListAPIView):
    queryset = ContractType.objects.all()
    serializer_class = ContractTypeSerializer


class CertificationList(generics.ListCreateAPIView):
    write_roles = MANAGERS
    queryset = Certification.objects.order_by('name')
    serializer_class = CertificationSerializer


class ServiceList(generics.ListAPIView):
    queryset = Service.objects.all()
    serializer_class = ServiceSerializer


class CareUnitList(generics.ListAPIView):
    serializer_class = CareUnitSerializer

    def get_queryset(self):
        qs = CareUnit.objects.select_related('service')
        if svc := self.request.query_params.get('service'):
            qs = qs.filter(service__name__icontains=svc)
        return qs


class ShiftTypeList(generics.ListAPIView):
    queryset = ShiftType.objects.all()
    serializer_class = ShiftTypeSerializer


class AbsenceTypeList(generics.ListAPIView):
    queryset = AbsenceType.objects.all()
    serializer_class = AbsenceTypeSerializer


class RuleList(generics.ListAPIView):
    queryset = Rule.objects.all()
    serializer_class = RuleSerializer
