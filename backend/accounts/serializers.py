from rest_framework import serializers
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils.text import slugify

from .models import User
from organizations.models import Organization  # adjust import path if Organization is elsewhere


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
        del kwargs
        user = self.context["request"].user
        validated_data = getattr(self, "validated_data", None)
        if not isinstance(validated_data, dict):
            raise serializers.ValidationError("New password is required.")
        user.set_password(validated_data["new_password"])
        user.save()
        return user


# ─── Change password (admin resets another user's) ────────

class AdminPasswordResetSerializer(serializers.Serializer):
    new_password = serializers.CharField(
        write_only=True, validators=[validate_password]
    )

    def save(self, **kwargs):
        del kwargs
        validated_data = getattr(self, "validated_data", None)
        if not isinstance(validated_data, dict):
            raise serializers.ValidationError("New password is required.")
        user = self.context["target_user"]
        user.set_password(validated_data["new_password"])
        user.save()
        return user   

class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(
        write_only=True, min_length=8, validators=[validate_password]
    )
    full_name = serializers.CharField(max_length=255)
    organization_name = serializers.CharField(max_length=255)

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return normalized

    @transaction.atomic
    def create(self, validated_data: dict) -> User:
        org_name = validated_data["organization_name"].strip()
        base_slug = slugify(org_name) or "workspace"
        slug = base_slug
        counter = 1
        while Organization.objects.filter(slug=slug).exists():
            counter += 1
            slug = f"{base_slug}-{counter}"

        # Adjust fields here if Organization does not have a `slug` column
        org = Organization.objects.create(name=org_name, slug=slug)

        parts = validated_data["full_name"].strip().split(None, 1)
        first_name = parts[0] if parts else ""
        last_name = parts[1] if len(parts) > 1 else ""

        user = User.objects.create_user(
            email=validated_data["email"],
            password=validated_data["password"],
            first_name=first_name,
            last_name=last_name,
            organization=org,
            role=User.Role.ORG_ADMIN,
        )
        return user