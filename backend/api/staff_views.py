"""Soignants : fiches, rôles, contrats, services et certifications."""
from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from .models import Contract, Staff, StaffCertification, StaffRole, StaffServiceAssignment
from .permissions import (
    MANAGERS,
    TeamObjectMixin,
    limit_to_team,
    require_staff,
    visible_to,
)
from .serializers import (
    ContractWriteSerializer,
    ServiceAssignmentWriteSerializer,
    StaffCertificationSerializer,
    StaffCertificationWriteSerializer,
    StaffDetailSerializer,
    StaffListSerializer,
    StaffRoleWriteSerializer,
    StaffWriteSerializer,
)


class StaffListCreate(generics.ListCreateAPIView):
    read_roles = MANAGERS

    def get_queryset(self):
        qs = limit_to_team(self.request, StaffListSerializer.with_related(Staff.objects.all()), 'pk__in')
        is_active = self.request.query_params.get('is_active')
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() == 'true')
        service = self.request.query_params.get('service')
        if service:
            qs = qs.filter(
                service_assignments__service__name__icontains=service,
                service_assignments__end_date__isnull=True
            )
        return qs

    def get_serializer_class(self):
        return StaffWriteSerializer if self.request.method == 'POST' else StaffListSerializer

    def create(self, request, *args, **kwargs):
        serializer = StaffWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        staff = serializer.save()
        return Response(StaffDetailSerializer(staff).data, status=status.HTTP_201_CREATED)


class StaffRetrieveUpdateDestroy(generics.RetrieveUpdateDestroyAPIView):
    read_roles = MANAGERS
    queryset = Staff.objects.all()

    def get_serializer_class(self):
        if self.request.method in ('PUT', 'PATCH'):
            return StaffWriteSerializer
        return StaffDetailSerializer


class StaffRoleCreate(generics.CreateAPIView):
    queryset = StaffRole.objects.all()
    serializer_class = StaffRoleWriteSerializer


class ContractCreate(generics.CreateAPIView):
    queryset = Contract.objects.all()
    serializer_class = ContractWriteSerializer


class ServiceAssignmentCreate(generics.CreateAPIView):
    queryset = StaffServiceAssignment.objects.all()
    serializer_class = ServiceAssignmentWriteSerializer


class CertificationPagination(PageNumberPagination):
    page_size_query_param = 'page_size'
    max_page_size = 10000


class StaffCertificationListCreate(generics.ListCreateAPIView):
    write_roles = MANAGERS
    pagination_class = CertificationPagination

    def get_queryset(self):
        return limit_to_team(self.request, visible_to(
            self.request.user, StaffCertification.objects.select_related('staff', 'certification')
        )).order_by('staff__last_name', 'staff__first_name', 'certification__name', 'id')

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return StaffCertificationWriteSerializer
        return StaffCertificationSerializer

    def perform_create(self, serializer):
        require_staff(self.request.user, serializer.validated_data['staff'].id)
        serializer.save()


class StaffCertificationUpdateDestroy(TeamObjectMixin, generics.RetrieveUpdateDestroyAPIView):
    write_roles = MANAGERS
    serializer_class = StaffCertificationWriteSerializer

    def get_queryset(self):
        return visible_to(self.request.user, StaffCertification.objects.all())
