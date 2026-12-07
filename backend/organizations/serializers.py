from rest_framework import serializers
from django.utils.text import slugify
from .models import Organization


# ─── Read (all authenticated users in the org) ────────────

class OrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = [
            "id", "name", "slug", "status", "plan_tier",
            "allow_negative_stock", "low_stock_default_threshold",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "slug", "created_at", "updated_at"]


# ─── Create (PLATFORM_ADMIN only) ─────────────────────────

class OrganizationCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = [
            "name", "slug", "status", "plan_tier",
            "allow_negative_stock", "low_stock_default_threshold",
        ]
        read_only_fields = ["id"]

    def validate_low_stock_default_threshold(self, value):
        if value < 0:
            raise serializers.ValidationError("Must be >= 0.")
        return value

    def create(self, validated_data):
        if not validated_data.get("slug"):
            validated_data["slug"] = slugify(validated_data["name"])
        return super().create(validated_data)


# ─── Update: PLATFORM_ADMIN (full control) ────────────────

class OrganizationAdminSerializer(serializers.ModelSerializer):
    """PLATFORM_ADMIN can change every field including status & plan_tier."""

    class Meta:
        model = Organization
        fields = [
            "name", "slug", "status", "plan_tier",
            "allow_negative_stock", "low_stock_default_threshold",
        ]
        read_only_fields = ["id", "slug"]

    def validate_low_stock_default_threshold(self, value):
        if value < 0:
            raise serializers.ValidationError("Must be >= 0.")
        return value


# ─── Update: ORG_ADMIN (limited fields) ───────────────────

class OrganizationOrgAdminSerializer(serializers.ModelSerializer):
    """ORG_ADMIN can update name and stock settings, but NOT status/plan_tier."""

    class Meta:
        model = Organization
        fields = [
            "name", "allow_negative_stock", "low_stock_default_threshold",
        ]
        read_only_fields = ["id"]

    def validate_low_stock_default_threshold(self, value):
        if value < 0:
            raise serializers.ValidationError("Must be >= 0.")
        return value   