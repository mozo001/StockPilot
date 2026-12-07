from django.db import models
from django.core.exceptions import ValidationError
from organizations.models import Organization
from catalog.models import Product
from accounts.models import User


class StockMovement(models.Model):
    class MovementType(models.TextChoices):
        PURCHASE_IN = "PURCHASE_IN", "Purchase In"
        SALE_OUT = "SALE_OUT", "Sale Out"
        ADJUSTMENT = "ADJUSTMENT", "Adjustment"
        RETURN = "RETURN", "Return"

    class ReferenceType(models.TextChoices):
        PURCHASE_ORDER = "PURCHASE_ORDER", "Purchase Order"
        SALES_ORDER = "SALES_ORDER", "Sales Order"
        MANUAL_ADJUSTMENT = "MANUAL_ADJUSTMENT", "Manual Adjustment"
        RETURN_ORDER = "RETURN_ORDER", "Return Order"

    organization = models.ForeignKey(
        Organization, on_delete=models.PROTECT, related_name="stock_movements"
    )
    product = models.ForeignKey(
        Product, on_delete=models.PROTECT, related_name="stock_movements"
    )
    movement_type = models.CharField(max_length=20, choices=MovementType.choices)
    quantity_delta = models.IntegerField()  # signed: +in, −out
    quantity_after = models.PositiveIntegerField()
    reference_type = models.CharField(
        max_length=30, choices=ReferenceType.choices, blank=True, default=""
    )
    reference_id = models.CharField(max_length=64, blank=True, default="")
    actor = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="stock_movements",
    )
    reason = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["organization", "product"]),
            models.Index(fields=["product", "created_at"]),
        ]

    def __str__(self):
        return f"{self.product.sku} {self.quantity_delta:+d} ({self.movement_type})"

    def clean(self):
        super().clean()
        if self.quantity_delta == 0:
            raise ValidationError({"quantity_delta": "Must be non-zero."})
        if self.quantity_after < 0:
            raise ValidationError({"quantity_after": "Cannot be negative."})
        if self.movement_type == self.MovementType.ADJUSTMENT and not self.reason:
            raise ValidationError({"reason": "Required for ADJUSTMENT moves."})

    def save(self, *args, **kwargs):
        if self.pk:
            raise ValidationError("StockMovement rows are immutable (append-only).")
        self.full_clean()
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("StockMovement rows cannot be deleted.")


class LowStockAlert(models.Model):
    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        NOTIFIED = "NOTIFIED", "Notified"
        RESOLVED = "RESOLVED", "Resolved"

    organization = models.ForeignKey(
        Organization, on_delete=models.PROTECT, related_name="low_stock_alerts"
    )
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="low_stock_alerts"
    )
    triggered_quantity = models.PositiveIntegerField()
    threshold_value = models.PositiveIntegerField()
    status = models.CharField(
        max_length=10, choices=Status.choices, default=Status.OPEN
    )
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["organization", "status"]),
        ]

    def __str__(self):
        return f"{self.product.sku} @ {self.triggered_quantity} (threshold {self.threshold_value})"   