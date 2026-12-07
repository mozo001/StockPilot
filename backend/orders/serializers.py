from rest_framework import serializers
from django.utils import timezone
from .models import (
    PurchaseOrder, PurchaseOrderItem,
    SalesOrder, SalesOrderItem,
)


# ─── Purchase Order Items ─────────────────────────────────

class PurchaseOrderItemSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = PurchaseOrderItem
        fields = [
            "id", "product", "product_sku",
            "quantity_ordered", "quantity_received", "unit_cost",
        ]
        read_only_fields = ["id", "quantity_received"]


# ─── Purchase Order (read) ────────────────────────────────

class PurchaseOrderSerializer(serializers.ModelSerializer):
    items = PurchaseOrderItemSerializer(many=True, read_only=True)
    total_amount = serializers.DecimalField(
        max_digits=14, decimal_places=2, read_only=True
    )

    class Meta:
        model = PurchaseOrder
        fields = [
            "id", "order_number", "supplier", "status",
            "expected_date", "notes", "items", "total_amount",
            "created_by", "approved_by", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "order_number", "organization",
            "created_by", "approved_by", "created_at", "updated_at",
        ]


# ─── Purchase Order (create with nested items) ────────────

class PurchaseOrderCreateSerializer(serializers.ModelSerializer):
    items = serializers.ListField(child=serializers.DictField(), write_only=True)

    class Meta:
        model = PurchaseOrder
        fields = ["supplier", "expected_date", "notes", "items"]

    def validate_supplier(self, value):
        org = self.context["request"].user.organization
        if value.organization_id != org.id:
            raise serializers.ValidationError(
                "Supplier does not belong to your organization."
            )
        return value

    def validate_items(self, value):
        if not value:
            raise serializers.ValidationError("At least one line item is required.")
        org = self.context["request"].user.organization
        seen_products = set()
        for i, item in enumerate(value):
            # Validate product exists and belongs to org
            product_id = item.get("product")
            if not product_id:
                raise serializers.ValidationError(
                    f"items[{i}]: 'product' is required."
                )
            try:
                from catalog.models import Product
                product = Product.objects.get(pk=product_id)
            except Product.DoesNotExist:
                raise serializers.ValidationError(
                    f"items[{i}]: Product {product_id} not found."
                )
            if product.organization_id != org.id:
                raise serializers.ValidationError(
                    f"items[{i}]: Product '{product.sku}' does not belong to your organization."
                )
            # Check duplicate product on same PO
            if product_id in seen_products:
                raise serializers.ValidationError(
                    f"items[{i}]: Duplicate product '{product.sku}' on the same order."
                )
            seen_products.add(product_id)

            # Validate quantity
            qty = item.get("quantity_ordered")
            if not qty or qty <= 0:
                raise serializers.ValidationError(
                    f"items[{i}]: 'quantity_ordered' must be > 0."
                )

            # Validate unit_cost
            cost = item.get("unit_cost")
            if cost is None or cost < 0:
                raise serializers.ValidationError(
                    f"items[{i}]: 'unit_cost' must be >= 0."
                )
        return value

    def create(self, validated_data):
        items_data = validated_data.pop("items")
        request = self.context["request"]
        org = request.user.organization
        year = timezone.now().year
        count = PurchaseOrder.objects.filter(
            organization=org,
            order_number__startswith=f"PO-{year}-",
        ).count() + 1
        order_number = f"PO-{year}-{count:04d}"

        po = PurchaseOrder.objects.create(
            organization=org,
            order_number=order_number,
            created_by=request.user,
            **validated_data,
        )
        for item in items_data:
            PurchaseOrderItem.objects.create(
                purchase_order=po,
                product_id=item["product"],
                quantity_ordered=item["quantity_ordered"],
                unit_cost=item["unit_cost"],
            )
        return po


# ─── Receive Action Serializer ────────────────────────────

class PurchaseOrderReceiveSerializer(serializers.Serializer):
    """POST /purchase-orders/{id}/receive/"""
    items = serializers.ListField(
        child=serializers.DictField(),
        help_text='[{"purchase_order_item_id": 1, "quantity": 5}, ...]',
    )

    def validate_items(self, value):
        if not value:
            raise serializers.ValidationError("At least one item is required.")
        for i, entry in enumerate(value):
            item_id = entry.get("purchase_order_item_id")
            qty = entry.get("quantity")
            if not item_id:
                raise serializers.ValidationError(
                    f"items[{i}]: 'purchase_order_item_id' is required."
                )
            if not qty or qty <= 0:
                raise serializers.ValidationError(
                    f"items[{i}]: 'quantity' must be a positive integer."
                )
        return value

    def validate(self, attrs):
        po = self.context["purchase_order"]
        for entry in attrs["items"]:
            item = po.items.filter(pk=entry["purchase_order_item_id"]).first()
            if not item:
                raise serializers.ValidationError(
                    f"Item {entry['purchase_order_item_id']} not found on this order."
                )
            remaining = item.quantity_ordered - item.quantity_received
            if entry["quantity"] > remaining:
                raise serializers.ValidationError(
                    f"Item '{item.product.sku}': receiving {entry['quantity']} "
                    f"exceeds remaining {remaining}."
                )
        return attrs

    def save(self, **kwargs):
        po = self.context["purchase_order"]
        for entry in self.validated_data["items"]:
            item = po.items.get(pk=entry["purchase_order_item_id"])
            item.quantity_received += entry["quantity"]
            item.save()

        # Update parent status
        all_received = all(
            i.quantity_received >= i.quantity_ordered for i in po.items.all()
        )
        any_received = any(i.quantity_received > 0 for i in po.items.all())
        po.status = (
            PurchaseOrder.Status.RECEIVED if all_received
            else PurchaseOrder.Status.PARTIALLY_RECEIVED
        )
        po.save()
        return po


# ─── Sales Order Items ────────────────────────────────────

class SalesOrderItemSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = SalesOrderItem
        fields = [
            "id", "product", "product_sku", "quantity_ordered", "unit_price",
        ]
        read_only_fields = ["id"]


# ─── Sales Order (read) ───────────────────────────────────

class SalesOrderSerializer(serializers.ModelSerializer):
    items = SalesOrderItemSerializer(many=True, read_only=True)
    total_amount = serializers.DecimalField(
        max_digits=14, decimal_places=2, read_only=True
    )

    class Meta:
        model = SalesOrder
        fields = [
            "id", "order_number", "customer_name", "customer_email",
            "status", "notes", "items", "total_amount",
            "created_by", "fulfilled_at", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "order_number", "organization",
            "created_by", "fulfilled_at", "created_at", "updated_at",
        ]


# ─── Sales Order (create with nested items) ───────────────

class SalesOrderCreateSerializer(serializers.ModelSerializer):
    items = serializers.ListField(child=serializers.DictField(), write_only=True)

    class Meta:
        model = SalesOrder
        fields = ["customer_name", "customer_email", "notes", "items"]

    def validate_items(self, value):
        if not value:
            raise serializers.ValidationError("At least one line item is required.")
        org = self.context["request"].user.organization
        seen_products = set()
        for i, item in enumerate(value):
            product_id = item.get("product")
            if not product_id:
                raise serializers.ValidationError(
                    f"items[{i}]: 'product' is required."
                )
            try:
                from catalog.models import Product
                product = Product.objects.get(pk=product_id)
            except Product.DoesNotExist:
                raise serializers.ValidationError(
                    f"items[{i}]: Product {product_id} not found."
                )
            if product.organization_id != org.id:
                raise serializers.ValidationError(
                    f"items[{i}]: Product '{product.sku}' does not belong to your organization."
                )
            if product_id in seen_products:
                raise serializers.ValidationError(
                    f"items[{i}]: Duplicate product '{product.sku}' on the same order."
                )
            seen_products.add(product_id)

            qty = item.get("quantity_ordered")
            if not qty or qty <= 0:
                raise serializers.ValidationError(
                    f"items[{i}]: 'quantity_ordered' must be > 0."
                )

            price = item.get("unit_price")
            if price is None or price < 0:
                raise serializers.ValidationError(
                    f"items[{i}]: 'unit_price' must be >= 0."
                )
        return value

    def create(self, validated_data):
        items_data = validated_data.pop("items")
        request = self.context["request"]
        org = request.user.organization
        year = timezone.now().year
        count = SalesOrder.objects.filter(
            organization=org,
            order_number__startswith=f"SO-{year}-",
        ).count() + 1
        order_number = f"SO-{year}-{count:04d}"

        so = SalesOrder.objects.create(
            organization=org,
            order_number=order_number,
            created_by=request.user,
            **validated_data,
        )
        for item in items_data:
            SalesOrderItem.objects.create(
                sales_order=so,
                product_id=item["product"],
                quantity_ordered=item["quantity_ordered"],
                unit_price=item["unit_price"],
            )
        return so   