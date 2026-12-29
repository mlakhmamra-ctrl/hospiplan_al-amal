"""Conversion des modèles en JSON et validation des données reçues."""
from datetime import UTC

from django.db import transaction
from rest_framework import serializers

from .models import (
    Absence,
    AbsenceType,
    CareUnit,
    Certification,
    Contract,
    ContractType,
    Role,
    Rule,
    Service,
    Shift,
    ShiftAssignment,
    ShiftRequiredCertification,
    ShiftType,
    Staff,
    StaffCertification,
    StaffRole,
    StaffServiceAssignment,
)

# ─── Serializers simples ───────────────────────────────────────

class RoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Role
        fields = ['id', 'name']


class ContractTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractType
        fields = '__all__'


class ContractSerializer(serializers.ModelSerializer):
    contract_type_name = serializers.CharField(
        source='contract_type.name', read_only=True)

    class Meta:
        model = Contract
        fields = ['id', 'staff', 'contract_type', 'contract_type_name',
                  'start_date', 'end_date', 'workload_percent']


class CertificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Certification
        fields = ['id', 'name']


class StaffCertificationSerializer(serializers.ModelSerializer):
    certification_name = serializers.CharField(
        source='certification.name', read_only=True)
    staff_name = serializers.CharField(
        source='staff.__str__', read_only=True)

    class Meta:
        model = StaffCertification
        fields = ['id', 'staff', 'staff_name', 'certification', 'certification_name',
                  'obtained_date', 'expiration_date']


class ServiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Service
        fields = ['id', 'name', 'manager', 'bed_capacity', 'criticality_level']


class CareUnitSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source='service.name', read_only=True)

    class Meta:
        model = CareUnit
        fields = ['id', 'service', 'service_name', 'name']


class ShiftTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShiftType
        fields = '__all__'


class AbsenceTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = AbsenceType
        fields = '__all__'


# ─── Staff ─────────────────────────────────────────────────────

class StaffRolesMixin(serializers.Serializer):
    roles = serializers.SerializerMethodField()

    def get_roles(self, obj):
        return [link.role.name for link in obj.staffrole_set.all()]


class StaffListSerializer(StaffRolesMixin, serializers.ModelSerializer):
    service         = serializers.SerializerMethodField()
    active_contract = serializers.SerializerMethodField()

    class Meta:
        model = Staff
        fields = ['id', 'first_name', 'last_name', 'email', 'phone',
                  'is_active', 'hire_date', 'roles', 'service', 'active_contract']

    @staticmethod
    def with_related(queryset):
        """Charge rôles, services et contrats en trois requêtes, quel que soit le nombre de soignants."""
        return queryset.prefetch_related(
            'staffrole_set__role', 'service_assignments__service', 'contracts__contract_type')

    def get_service(self, obj):
        """Service actuel du soignant."""
        return next((a.service.name for a in obj.service_assignments.all() if a.end_date is None), None)

    def get_active_contract(self, obj):
        contract = next((c for c in obj.contracts.all() if c.end_date is None), None)
        return contract and {
            'type': contract.contract_type.name,
            'workload_percent': contract.workload_percent,
        }


class StaffDetailSerializer(StaffRolesMixin, serializers.ModelSerializer):
    certifications = StaffCertificationSerializer(many=True, read_only=True)
    contracts      = ContractSerializer(many=True, read_only=True)

    class Meta:
        model = Staff
        fields = ['id', 'first_name', 'last_name', 'email', 'phone',
                  'is_active', 'hire_date', 'created_at',
                  'roles', 'certifications', 'contracts']
        read_only_fields = ['created_at']


class StaffWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Staff
        fields = ['first_name', 'last_name', 'email', 'phone',
                  'is_active', 'hire_date']


class StaffRoleWriteSerializer(serializers.Serializer):
    """
    Serializer explicite : staff_role a une clé composite (staff, role) que
    ModelSerializer ne sait pas gérer.
    """
    staff = serializers.PrimaryKeyRelatedField(queryset=Staff.objects.all())
    role = serializers.PrimaryKeyRelatedField(queryset=Role.objects.all())

    def validate(self, attrs):
        if StaffRole.objects.filter(**attrs).exists():
            raise serializers.ValidationError({'detail': 'Ce soignant a déjà ce rôle.'})
        return attrs

    def create(self, validated_data):
        # bulk_create force un INSERT : save() écraserait un autre rôle du soignant
        return StaffRole.objects.bulk_create([StaffRole(**validated_data)])[0]

    def to_representation(self, instance):
        return {'staff': instance.staff_id, 'role': instance.role_id}


class ContractWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Contract
        fields = ['staff', 'contract_type', 'start_date', 'end_date', 'workload_percent']


class ServiceAssignmentWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = StaffServiceAssignment
        fields = ['staff', 'service', 'start_date', 'end_date']


class StaffCertificationWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = StaffCertification
        fields = ['id', 'staff', 'certification', 'obtained_date', 'expiration_date']

    def validate(self, attrs):
        def value(name):
            return attrs.get(name, getattr(self.instance, name, None))

        if value('expiration_date') and value('expiration_date') <= value('obtained_date'):
            raise serializers.ValidationError({'expiration_date': "L'expiration doit être postérieure à l'obtention."})
        others = StaffCertification.objects.filter(
            staff=value('staff'), certification=value('certification'))
        if not self.instance and others.exists():
            raise serializers.ValidationError({'detail': 'Ce soignant a déjà cette certification : renouvelez-la.'})
        return attrs


# ─── Shift ─────────────────────────────────────────────────────

class ShiftHoursMixin(serializers.Serializer):
    """Heures de l'hôpital, lues et écrites sans conversion de fuseau (voir WallClockField)."""
    start_datetime = serializers.DateTimeField(default_timezone=UTC)
    end_datetime = serializers.DateTimeField(default_timezone=UTC)


class ShiftListSerializer(ShiftHoursMixin, serializers.ModelSerializer):
    care_unit_name  = serializers.CharField(
        source='care_unit.name', read_only=True)
    service_name    = serializers.CharField(
        source='care_unit.service.name', read_only=True)
    shift_type_name = serializers.CharField(
        source='shift_type.name', read_only=True)
    is_night        = serializers.BooleanField(
        source='shift_type.night_shift', read_only=True)
    is_weekend      = serializers.BooleanField(
        source='shift_type.weekend_shift', read_only=True)
    assigned_count  = serializers.SerializerMethodField()
    required_certifications = serializers.SerializerMethodField()

    class Meta:
        model = Shift
        fields = ['id', 'care_unit', 'care_unit_name', 'service_name',
                  'shift_type', 'shift_type_name', 'is_night', 'is_weekend',
                  'start_datetime', 'end_datetime', 'min_staff', 'max_staff',
                  'assigned_count', 'required_certifications']

    def get_assigned_count(self, obj):
        # Annoté dans les listes, pour éviter une requête par garde
        total = getattr(obj, 'assigned_total', None)
        return obj.assignments.count() if total is None else total

    def get_required_certifications(self, obj):
        return [
            {'certification': r.certification_id, 'certification_name': r.certification.name}
            for r in obj.required_certifications.all()
        ]


class ShiftWriteSerializer(ShiftHoursMixin, serializers.ModelSerializer):
    required_certification_ids = serializers.PrimaryKeyRelatedField(
        queryset=Certification.objects.all(), many=True, write_only=True, required=False)

    class Meta:
        model = Shift
        fields = ['care_unit', 'shift_type', 'start_datetime',
                  'end_datetime', 'min_staff', 'max_staff', 'required_certification_ids']

    def validate(self, attrs):
        def value(name):
            stored = getattr(self.instance, name, None)
            return attrs.get(name, stored.replace(tzinfo=UTC) if hasattr(stored, 'tzinfo') else stored)

        if value('end_datetime') <= value('start_datetime'):
            raise serializers.ValidationError({'end_datetime': 'La fin doit être après le début.'})
        if value('max_staff') is not None and value('max_staff') < (value('min_staff') or 1):
            raise serializers.ValidationError({'max_staff': "L'effectif maximal est inférieur au minimum."})
        return attrs

    def _set_certifications(self, shift, certifications):
        ShiftRequiredCertification.objects.filter(shift=shift).delete()
        ShiftRequiredCertification.objects.bulk_create([
            ShiftRequiredCertification(shift=shift, certification=c) for c in set(certifications)
        ])

    @transaction.atomic
    def create(self, validated_data):
        certifications = validated_data.pop('required_certification_ids', [])
        shift = super().create(validated_data)
        self._set_certifications(shift, certifications)
        return shift

    @transaction.atomic
    def update(self, instance, validated_data):
        certifications = validated_data.pop('required_certification_ids', None)
        shift = super().update(instance, validated_data)
        if certifications is not None:
            self._set_certifications(shift, certifications)
        return shift


# ─── ShiftAssignment ───────────────────────────────────────────

class ShiftAssignmentSerializer(serializers.ModelSerializer):
    staff_name = serializers.CharField(source='staff.__str__', read_only=True)
    shift_info = serializers.SerializerMethodField()

    class Meta:
        model = ShiftAssignment
        fields = ['id', 'shift', 'staff', 'staff_name', 'shift_info', 'assigned_at']
        read_only_fields = ['assigned_at']

    def get_shift_info(self, obj):
        s = obj.shift
        return {
            'care_unit': s.care_unit.name,
            'service':   s.care_unit.service.name,
            'start':     s.start_datetime,
            'end':       s.end_datetime,
            'type':      s.shift_type.name,
        }


class ShiftAssignmentWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShiftAssignment
        fields = ['shift', 'staff']


# ─── Absence ───────────────────────────────────────────────────

class AbsenceSerializer(serializers.ModelSerializer):
    absence_type_name = serializers.CharField(
        source='absence_type.name', read_only=True)
    staff_name = serializers.CharField(
        source='staff.__str__', read_only=True)

    class Meta:
        model = Absence
        fields = ['id', 'staff', 'staff_name', 'absence_type',
                  'absence_type_name', 'start_date', 'expected_end_date',
                  'actual_end_date', 'is_planned']

    def validate(self, attrs):
        def value(name):
            return attrs.get(name, getattr(self.instance, name, None))

        for field in ('expected_end_date', 'actual_end_date'):
            if value(field) and value(field) < value('start_date'):
                raise serializers.ValidationError(
                    {field: "La fin de l'absence ne peut pas précéder son début."})
        return attrs


# ─── Divers ────────────────────────────────────────────────────

class RuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Rule
        fields = '__all__'
