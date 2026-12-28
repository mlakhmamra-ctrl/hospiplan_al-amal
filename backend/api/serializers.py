from rest_framework import serializers
from .models import (
    Staff, Role, ContractType, Contract,
    Certification, StaffCertification,
    Service, CareUnit,
    ShiftType, Shift, ShiftRequiredCertification, ShiftAssignment,
    AbsenceType, Absence, PatientLoad, StaffLoan, Rule,
)
from django.db import connection, transaction


# ─── Helpers ───────────────────────────────────────────────────

def get_roles_for_staff(staff_id):
    """Requête directe sans passer par le modèle StaffRole (clé composite)."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT r.name FROM role r "
            "JOIN staff_role sr ON r.id = sr.role_id "
            "WHERE sr.staff_id = %s",
            [staff_id]
        )
        return [row[0] for row in cursor.fetchall()]


def get_service_for_staff(staff_id):
    """Service actuel du soignant."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT s.name FROM service s "
            "JOIN staff_service_assignment ssa ON s.id = ssa.service_id "
            "WHERE ssa.staff_id = %s AND ssa.end_date IS NULL "
            "LIMIT 1",
            [staff_id]
        )
        row = cursor.fetchone()
        return row[0] if row else None


def get_required_certs_for_shift(shift_id):
    """Certifications requises pour une garde."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT c.id, c.name FROM certification c "
            "JOIN shift_required_certification src ON c.id = src.certification_id "
            "WHERE src.shift_id = %s",
            [shift_id]
        )
        return [{'certification': row[0], 'certification_name': row[1]}
                for row in cursor.fetchall()]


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

class StaffListSerializer(serializers.ModelSerializer):
    roles           = serializers.SerializerMethodField()
    service         = serializers.SerializerMethodField()
    active_contract = serializers.SerializerMethodField()

    class Meta:
        model = Staff
        fields = ['id', 'first_name', 'last_name', 'email', 'phone',
                  'is_active', 'hire_date', 'roles', 'service', 'active_contract']

    def get_roles(self, obj):
        return get_roles_for_staff(obj.id)

    def get_service(self, obj):
        return get_service_for_staff(obj.id)

    def get_active_contract(self, obj):
        c = obj.contracts.filter(
            end_date__isnull=True
        ).select_related('contract_type').first()
        if c:
            return {
                'type': c.contract_type.name,
                'workload_percent': c.workload_percent
            }
        return None


class StaffDetailSerializer(serializers.ModelSerializer):
    roles          = serializers.SerializerMethodField()
    certifications = StaffCertificationSerializer(many=True, read_only=True)
    contracts      = ContractSerializer(many=True, read_only=True)

    class Meta:
        model = Staff
        fields = ['id', 'first_name', 'last_name', 'email', 'phone',
                  'is_active', 'hire_date', 'created_at',
                  'roles', 'certifications', 'contracts']
        read_only_fields = ['created_at']

    def get_roles(self, obj):
        return get_roles_for_staff(obj.id)


class StaffWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Staff
        fields = ['first_name', 'last_name', 'email', 'phone',
                  'is_active', 'hire_date']


# ─── Shift ─────────────────────────────────────────────────────

class ShiftListSerializer(serializers.ModelSerializer):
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
        return obj.assignments.count()

    def get_required_certifications(self, obj):
        return get_required_certs_for_shift(obj.id)


class ShiftWriteSerializer(serializers.ModelSerializer):
    required_certification_ids = serializers.PrimaryKeyRelatedField(
        queryset=Certification.objects.all(), many=True, write_only=True, required=False)

    class Meta:
        model = Shift
        fields = ['care_unit', 'shift_type', 'start_datetime',
                  'end_datetime', 'min_staff', 'max_staff', 'required_certification_ids']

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

class PatientLoadSerializer(serializers.ModelSerializer):
    care_unit_name = serializers.CharField(
        source='care_unit.name', read_only=True)

    class Meta:
        model = PatientLoad
        fields = '__all__'


class StaffLoanSerializer(serializers.ModelSerializer):
    from_service_name = serializers.CharField(
        source='from_service.name', read_only=True)
    to_service_name   = serializers.CharField(
        source='to_service.name',   read_only=True)
    staff_name        = serializers.CharField(
        source='staff.__str__',     read_only=True)

    class Meta:
        model = StaffLoan
        fields = '__all__'


class RuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Rule
        fields = '__all__'