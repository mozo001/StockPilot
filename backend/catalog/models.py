from django.db import models
from django.core.exceptions import ValidationError
from organizations.models import Organization


class Product(models.Model):
    class UnitChoices(models.TextChoices):
        PCS = "PCS", "Pieces"
        BOX = "BOX", "Box"
        KG = "KG", "Kilograms"
        LITER = "LITER", "Liters"
        PACK = "PACK", "Pack"

    organization = models.ForeignKey(
        Organization, on_delete=models.PROTECT, related_name="products"
    )
    sku = models.CharField(max_length=64, blank=False)
    name = models.CharField(max_length=255, blank=False)
    description = models.TextField(blank=True, default="")
    unit_of_measure = models.CharField(
        max_length=10, choices=UnitChoices.choices, default=UnitChoices.PCS
    )
    cost_price = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    selling_price = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    quantity_on_hand = models.PositiveIntegerField(default=0)
    reserved_quantity = models.PositiveIntegerField(default=0)
    reorder_threshold = models.PositiveIntegerField(default=10)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "sku"],
                name="unique_sku_per_org",
            ),
        ]
        indexes = [
            models.Index(fields=["organization", "is_active"]),
            models.Index(fields=["organization", "quantity_on_hand"]),
        ]

    def __str__(self):
        return f"{self.sku} – {self.name}"

    def clean(self):
        super().clean()
        if self.cost_price < 0:
            raise ValidationError({"cost_price": "Must be >= 0."})
        if self.selling_price < 0:
            raise ValidationError({"selling_price": "Must be >= 0."})
        if self.reorder_threshold < 0:
            raise ValidationError({"reorder_threshold": "Must be >= 0."})
        if self.reserved_quantity > self.quantity_on_hand:
            raise ValidationError(
                {"reserved_quantity": "Cannot exceed quantity_on_hand."}
            )

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    @property
    def available_quantity(self):
        return self.quantity_on_hand - self.reserved_quantity


class Supplier(models.Model):
    class PaymentTermChoices(models.TextChoices):
        COD = "COD", "Cash on Delivery"
        NET_15 = "NET_15", "Net 15"
        NET_30 = "NET_30", "Net 30"
        PREPAID = "PREPAID", "Prepaid"

    organization = models.ForeignKey(
        Organization, on_delete=models.PROTECT, related_name="suppliers"
    )
    name = models.CharField(max_length=255, blank=False)
    contact_name = models.CharField(max_length=255, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=30, blank=True, default="")
    address = models.TextField(blank=True, default="")
    payment_terms = models.CharField(
        max_length=10,
        choices=PaymentTermChoices.choices,
        default=PaymentTermChoices.NET_30,
        blank=True,
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=["organization", "is_active"]),
        ]

    def __str__(self):
        return self.name   