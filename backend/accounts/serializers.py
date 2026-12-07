from rest_framework import serializers
from django.contrib.auth.password_validation import validate_password
from .models import User


# ─── Read (profile / list) ────────────────────────────────

class UserSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(
        source="organization.name", read_only=True, default=None
    )

    class Meta:
        model = User
        fields = [
            "id", "email", "first_name", "last_name",
            "organization", "organization_name",
            "role", "is_active", "created_at",
        ]
        read_only_fields = [
            "id", "email", "organization", "role", "is_active", "created_at",
        ]


# ─── Create (registration / admin creates user) ───────────

class UserCreateSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True, validators=[validate_password]
    )

    class Meta:
        model = User
        fields = [
            "email", "password", "first_name", "last_name",
            "organization", "role", "is_active",
        ]

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value.lower()

    def validate(self, attrs):
        role = attrs.get("role", User.Role.AUDITOR)
        org = attrs.get("organization")
        if role in User.TENANT_ROLES and not org:
            raise serializers.ValidationError(
                {"organization": "Required for tenant roles."}
            )
        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


# ─── Update (self-service: name, email) ───────────────────

class UserUpdateSerializer(serializers.ModelSerializer):
    """User can update their own name fields only."""

    class Meta:
        model = User
        fields = ["first_name", "last_name"]


# ─── Admin update (ORG_ADMIN / PLATFORM_ADMIN) ────────────

class UserAdminUpdateSerializer(serializers.ModelSerializer):
    """Role, organization, is_active — restricted to admins."""

    class Meta:
        model = User
        fields = ["first_name", "last_name", "organization", "role", "is_active"]

    def validate(self, attrs):
        # If changing role to a tenant role, org must exist
        role = attrs.get("role", getattr(self.instance, "role", None))
        org = attrs.get("organization", getattr(self.instance, "organization", None))
        if role in User.TENANT_ROLES and not org:
            raise serializers.ValidationError(
                {"organization": "Required for tenant roles."}
            )
        return attrs


# ─── Password reset ───────────────────────────────────────

class PasswordResetSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(
        write_only=True, validators=[validate_password]
    )

    def validate_old_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Incorrect current password.")
        return value

    def save(self, **kwargs):
        user = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.save()
        return user


# ─── Change password (admin resets another user's) ────────

class AdminPasswordResetSerializer(serializers.Serializer):
    new_password = serializers.CharField(
        write_only=True, validators=[validate_password]
    )

    def save(self, **kwargs):
        user = self.context["target_user"]
        user.set_password(self.validated_data["new_password"])
        user.save()
        return user   