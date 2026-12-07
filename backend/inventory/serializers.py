from rest_framework import serializers
from .models import StockMovement, LowStockAlert
from catalog.models import Product


# ─── StockMovement (read-only ledger) ─────────────────────

class StockMovementSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    actor_email = serializers.EmailField(source="actor.email", read_only=True, default=None)

    class Meta:
        model = StockMovement
        fields = [
            "id", "product", "product_sku", "movement_type",
            "quantity_delta", "quantity_after",
            "reference_type", "reference_id",
            "actor", "actor_email", "reason", "created_at",
        ]
        read_only_fields = [
            "id", "organization", "created_at",
        ]


# ─── Stock Adjustment (manual write input) ────────────────

class StockAdjustmentSerializer(serializers.Serializer):
    """POST /stock-movements/adjust/ — manual stock adjustment."""
    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all()
    )
    quantity_delta = serializers.IntegerField(
        help_text="Positive to add stock, negative to remove. Cannot be zero."
    )
    reason = serializers.CharField(
        max_length=500,
        help_text="Explanation for the adjustment (required).",
    )

    def validate_quantity_delta(self, value):
        if value == 0:
            raise serializers.ValidationError("quantity_delta must be non-zero.")
        return value

    def validate_product(self, value):
        org = self.context["request"].user.organization
        if value.organization_id != org.id:
            raise serializers.ValidationError(
                "Product does not belong to your organization."
            )
        return value

    def validate(self, attrs):
        product = attrs["product"]
        delta = attrs["quantity_delta"]
        new_qty = product.quantity_on_hand + delta
        if new_qty < 0 and not product.organization.allow_negative_stock:
            raise serializers.ValidationError(
                {
                    "quantity_delta": (
                        f"Result would be {new_qty}. "
                        "Organization does not allow negative stock."
                    )
                }
            )
        return attrs

    def create(self, validated_data):
        request = self.context["request"]
        product = validated_data["product"]
        delta = validated_data["quantity_delta"]
        new_qty = product.quantity_on_hand + delta

        # Update product stock
        product.quantity_on_hand = new_qty
        product.save()

        # Record the ledger entry
        return StockMovement.objects.create(
            organization=request.user.organization,
            product=product,
            movement_type=StockMovement.MovementType.ADJUSTMENT,
            quantity_delta=delta,
            quantity_after=new_qty,
            reference_type=StockMovement.ReferenceType.MANUAL_ADJUSTMENT,
            actor=request.user,
            reason=validated_data["reason"],
        )


# ─── LowStockAlert ────────────────────────────────────────

class LowStockAlertSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = LowStockAlert
        fields = [
            "id", "product", "product_sku",
            "triggered_quantity", "threshold_value",
            "status", "created_at", "resolved_at",
        ]
        read_only_fields = [
            "id", "organization", "created_at", "resolved_at",
        ]   