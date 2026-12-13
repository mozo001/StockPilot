from rest_framework import serializers

from organizations.models import Organization
from .models import Product, Supplier


# ─── Product ──────────────────────────────────────────────

class ProductSerializer(serializers.ModelSerializer):
    """Read-only representation (GET list/detail)."""
    available_quantity = serializers.IntegerField(read_only=True)
    organization = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Product
        fields = [
            "id", "organization", "sku", "name", "description",
            "unit_of_measure", "cost_price", "selling_price",
            "quantity_on_hand", "reserved_quantity", "available_quantity",
            "reorder_threshold", "is_active",
            "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "organization", "quantity_on_hand",
            "reserved_quantity", "created_at", "updated_at",
        ]


class ProductCreateSerializer(serializers.ModelSerializer):
    """POST — stock fields are read-only; org comes from request context."""
    organization = serializers.PrimaryKeyRelatedField(
        queryset=Organization.objects.all(),
        required=False,
    )

    class Meta:
        model = Product
        fields = [
             "id","organization", "sku", "name", "description", "unit_of_measure",
            "cost_price", "selling_price", "reorder_threshold", "is_active",
        ]

    def validate_sku(self, value):
        org = self.context["request"].user.organization
        if Product.objects.filter(organization=org, sku=value).exists():
            raise serializers.ValidationError(
                f"SKU '{value}' already exists in your organization."
            )
        return value

    def validate_cost_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Must be >= 0.")
        return value

    def validate_selling_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Must be >= 0.")
        return value

    def validate_reorder_threshold(self, value):
        if value is None:
            return self.context["request"].user.organization.low_stock_default_threshold
        if value < 0:
            raise serializers.ValidationError("Must be >= 0.")
        return value

    def create(self, validated_data):
        if "reorder_threshold" not in validated_data:
            validated_data["reorder_threshold"] = (
                self.context["request"].user.organization.low_stock_default_threshold
            )
        validated_data["organization"] = self.context["request"].user.organization
        return super().create(validated_data)


class ProductUpdateSerializer(serializers.ModelSerializer):
    """PATCH/PUT — stock fields still read-only."""
    organization = serializers.PrimaryKeyRelatedField(
        queryset=Organization.objects.all(),
        required=False,
    )

    class Meta:
        model = Product
        fields = [
            "sku", "name", "organization", "description", "unit_of_measure",
            "cost_price", "selling_price", "reorder_threshold", "is_active",
        ]
        read_only_fields = ["id", "organization", "quantity_on_hand", "reserved_quantity"]

    def validate_sku(self, value):
        if self.instance is not None:
            org = self.instance.organization
            qs = Product.objects.filter(organization=org, sku=value)
            if self.instance.pk:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError(
                    f"SKU '{value}' already exists in your organization."
                )
        return value

    def validate_cost_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Must be >= 0.")
        return value

    def validate_selling_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Must be >= 0.")
        return value


# ─── Supplier ─────────────────────────────────────────────

class SupplierSerializer(serializers.ModelSerializer):
    """Read-only representation."""
    organization = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Supplier
        fields = [
            "id", "organization", "name", "contact_name", "email",
            "phone", "address", "payment_terms", "is_active",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "organization", "created_at", "updated_at"]


class SupplierCreateSerializer(serializers.ModelSerializer):
    organization = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Supplier
        fields = [
            "name", "organization", "contact_name", "email", "phone",
            "address", "payment_terms", "is_active",
        ]

    def create(self, validated_data):
        validated_data["organization"] = self.context["request"].user.organization
        return super().create(validated_data)   