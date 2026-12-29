"""Rôles applicatifs et droits d'accès à l'API."""
from django.db.models import Q
from django.utils import timezone
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import SAFE_METHODS, BasePermission

from .models import Account, Service, Staff, StaffServiceAssignment

ADMIN = Account.ADMIN
CADRE = Account.CADRE
SOIGNANT = Account.SOIGNANT

ALL_ROLES = {ADMIN, CADRE, SOIGNANT}
MANAGERS = {ADMIN, CADRE}


def get_role(user):
    """Rôle de l'utilisateur, ou None s'il n'a accès à rien."""
    if not user.is_authenticated:
        return None
    if user.is_superuser:
        return ADMIN
    account = getattr(user, 'account', None)
    return account.role if account else None


def visible_to(user, queryset):
    """Un soignant ne voit que ses propres enregistrements."""
    if get_role(user) == SOIGNANT:
        return queryset.filter(staff_id=user.account.staff_id)
    return queryset


def managed_services(user):
    """Services dirigés par ce cadre (vide pour les autres rôles ou sans service)."""
    if get_role(user) != CADRE or not user.account.staff_id:
        return []
    return list(Service.objects.filter(manager=user.account.staff_id).order_by('name'))


def managed_service_ids(user):
    """
    Services auxquels se limite l'utilisateur, ou None s'il n'a pas de limite :
    administrateur, ou cadre qui ne dirige aucun service en particulier.
    """
    return {s.id for s in managed_services(user)} or None


def _members(service_ids):
    today = timezone.localdate()
    return StaffServiceAssignment.objects.filter(
        Q(end_date__isnull=True) | Q(end_date__gte=today), service__in=service_ids, start_date__lte=today)


def team_of(service_ids):
    """Soignants actifs affectés aujourd'hui à ces services."""
    return Staff.objects.filter(is_active=True, pk__in=_members(service_ids).values('staff'))


def limit_to_team(request, queryset, field='staff__in'):
    """Avec ?equipe=1, un cadre ne reçoit que les soignants de ses services."""
    managed = managed_service_ids(request.user) if request.query_params.get('equipe') else None
    return queryset.filter(**{field: team_of(managed)}) if managed else queryset


def require_service(user, service_id):
    """Refuse (403) de modifier une garde d'un service que le cadre ne dirige pas."""
    managed = managed_service_ids(user)
    if managed and service_id not in managed:
        raise PermissionDenied('Cette garde appartient à un service que vous ne dirigez pas.')


def require_staff(user, staff_id):
    """Refuse (403) de modifier le dossier d'un soignant hors des services du cadre."""
    managed = managed_service_ids(user)
    if managed and not _members(managed).filter(staff=staff_id).exists():
        raise PermissionDenied("Ce soignant n'appartient pas à un service que vous dirigez.")


class TeamObjectMixin:
    """Vue de détail d'un objet lié à un soignant : un cadre ne modifie que son équipe."""

    def check_object_permissions(self, request, obj):
        super().check_object_permissions(request, obj)
        if request.method not in SAFE_METHODS:
            require_staff(request.user, obj.staff_id)

    def perform_update(self, serializer):
        if staff := serializer.validated_data.get('staff'):
            require_staff(self.request.user, staff.id)
        serializer.save()


class RolePermission(BasePermission):
    """
    Lecture ouverte à tous les rôles et écriture réservée à l'administrateur,
    sauf si la vue définit `read_roles` ou `write_roles`.
    """

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            allowed = getattr(view, 'read_roles', ALL_ROLES)
        else:
            allowed = getattr(view, 'write_roles', {ADMIN})
        return get_role(request.user) in allowed


class SessionAuth(SessionAuthentication):
    """Répond 401 (et non 403) quand l'utilisateur n'est pas connecté."""

    def authenticate_header(self, request):
        return 'Session'
