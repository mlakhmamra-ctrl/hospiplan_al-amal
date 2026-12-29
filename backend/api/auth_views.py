"""Connexion, session courante et gestion des comptes."""
from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import generics, serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from .models import Account, Staff
from .permissions import ADMIN, ALL_ROLES, SOIGNANT, get_role, managed_services

User = get_user_model()


def describe(user):
    role = get_role(user)
    if role is None:
        return None
    account = getattr(user, 'account', None)
    staff = account.staff if account else None
    return {
        'username': user.username,
        'role': role,
        'staff': staff.id if staff else None,
        'staff_name': str(staff) if staff else None,
        'services': [s.name for s in managed_services(user)],
    }


class HealthView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'status': 'ok'})


@method_decorator(ensure_csrf_cookie, name='dispatch')
class MeView(APIView):
    """Utilisateur connecté (ou null). Dépose aussi le cookie CSRF."""
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'user': describe(request.user)})


class LoginThrottle(SimpleRateThrottle):
    """Limite les essais par nom d'utilisateur."""
    scope = 'login'

    def get_cache_key(self, request, view):
        username = str(request.data.get('username', '')).strip().lower()
        return self.cache_format % {'scope': self.scope, 'ident': username.encode().hex()[:200]}


@method_decorator(csrf_protect, name='dispatch')
class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [LoginThrottle]

    def post(self, request):
        username = str(request.data.get('username', '')).strip()
        password = str(request.data.get('password', ''))
        # Les téléphones mettent une majuscule au début de l'identifiant
        same_name = list(User.objects.filter(username__iexact=username).values_list('username', flat=True)[:2])
        if len(same_name) == 1:
            username = same_name[0]
        user = authenticate(request, username=username, password=password)
        if user is None and password != password.strip():   # espace copiée avec le mot de passe
            user = authenticate(request, username=username, password=password.strip())
        if user is None or get_role(user) is None:
            return Response({'detail': 'Identifiant ou mot de passe incorrect.'}, status=400)
        login(request, user)
        return Response({'user': describe(user)})


class LogoutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        logout(request)
        return Response(status=204)


class PasswordView(APIView):
    """Changement de son propre mot de passe."""
    write_roles = ALL_ROLES

    def post(self, request):
        user = request.user
        if not user.check_password(str(request.data.get('current_password', ''))):
            return Response({'current_password': ['Mot de passe actuel incorrect.']}, status=400)
        password = str(request.data.get('new_password', ''))
        try:
            validate_password(password, user)
        except DjangoValidationError as exc:
            return Response({'new_password': exc.messages}, status=400)
        user.set_password(password)
        user.save(update_fields=['password'])
        update_session_auth_hash(request, user)   # garde la session courante, ferme les autres
        return Response(status=204)


class AccountSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, required=False)
    role = serializers.ChoiceField(choices=Account.ROLE_CHOICES)
    staff = serializers.PrimaryKeyRelatedField(
        queryset=Staff.objects.all(), allow_null=True, required=False)
    is_active = serializers.BooleanField(required=False, default=True)

    def to_representation(self, user):
        account = getattr(user, 'account', None)
        staff = account.staff if account else None
        return {
            'id': user.id,
            'username': user.username,
            'role': get_role(user),
            'is_superuser': user.is_superuser,
            'is_active': user.is_active,
            'staff': staff.id if staff else None,
            'staff_name': str(staff) if staff else None,
        }

    def validate_username(self, value):
        User.username_validator(value)
        others = User.objects.filter(username__iexact=value)
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError('Cet identifiant est déjà utilisé.')
        return value

    def validate_password(self, value):
        try:
            validate_password(value, self.instance)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc
        return value

    def validate(self, attrs):
        user = self.instance
        if user is None and not attrs.get('password'):
            raise serializers.ValidationError({'password': 'Mot de passe requis.'})
        if user and user.is_superuser and ({'role', 'staff'} & attrs.keys()):
            raise serializers.ValidationError("Le rôle d'un superutilisateur n'est pas modifiable ici.")
        if user and user == self.context['request'].user and (
            attrs.get('is_active') is False or attrs.get('role', ADMIN) != ADMIN
        ):
            raise serializers.ValidationError('Vous ne pouvez pas retirer vos propres droits.')

        account = getattr(user, 'account', None)
        role = attrs.get('role', account.role if account else None)
        staff = attrs.get('staff', account.staff if account else None)
        if role == SOIGNANT and staff is None:
            raise serializers.ValidationError({'staff': 'Un compte soignant doit être lié à une fiche soignant.'})
        if attrs.get('staff'):
            linked = Account.objects.filter(staff=attrs['staff'])
            if user:
                linked = linked.exclude(user=user)
            if linked.exists():
                raise serializers.ValidationError({'staff': 'Ce soignant a déjà un compte.'})
        return attrs

    @transaction.atomic
    def create(self, data):
        user = User.objects.create_user(
            data['username'], password=data['password'], is_active=data['is_active'])
        Account.objects.create(user=user, role=data['role'], staff=data.get('staff'))
        return user

    @transaction.atomic
    def update(self, user, data):
        if 'password' in data:
            user.set_password(data['password'])
        user.username = data.get('username', user.username)
        user.is_active = data.get('is_active', user.is_active)
        user.save()
        changes = {k: data[k] for k in ('role', 'staff') if k in data}
        if changes:
            Account.objects.update_or_create(user=user, defaults=changes)
        return User.objects.get(pk=user.pk)


class AccountListCreate(generics.ListCreateAPIView):
    read_roles = write_roles = {ADMIN}
    queryset = User.objects.select_related('account__staff').order_by('username')
    serializer_class = AccountSerializer


class AccountUpdate(generics.UpdateAPIView):
    read_roles = write_roles = {ADMIN}
    http_method_names = ['patch', 'options']
    queryset = User.objects.all()
    serializer_class = AccountSerializer
