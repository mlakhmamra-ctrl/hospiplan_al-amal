"""Rôles applicatifs et droits d'accès à l'API."""
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import SAFE_METHODS, BasePermission

from .models import Account, Service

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
