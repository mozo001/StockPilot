from decimal import Decimal, InvalidOperation

from django.utils import timezone
from rest_framework import serializers

from catalog.models import Product
from .models import (
    PurchaseOrder,
    PurchaseOrderItem,
    SalesOrder,
    SalesOrderItem,
)


def _parse_non_negative_decimal(raw_value, field_name: str, index: int) -> Decimal:
    if raw_value is None or raw_value == "":
        raise serializers.ValidationError(
            f"items[{index}]: '{field_name}' is required."
        )
    try:
        parsed = Decimal(str(raw_value))
    except (InvalidOperation, TypeError, ValueError):
        raise serializers.ValidationError(
            f"items[{index}]: '{field_name}' must be a valid decimal."
        )
    if parsed.is_nan() or parsed.is_infinite():
        raise serializers.ValidationError(
            f"items[{index}]: '{field_name}' must be a finite decimal."
        )
    if parsed < 0:
        raise serializers.ValidationError(
            f"items[{index}]: '{field_name}' must be >= 0."
        )
    return parsed


def _parse_positive_int(raw_value, field_name: str, index: int) -> int:
    if isinstance(raw_value, bool) or raw_value is None or raw_value == "":
        raise serializers.ValidationError(
            f"items[{index}]: '{field_name}' is required."
        )
    try:
        parsed = int(raw_value)
    except (TypeError, ValueError):
        raise serializers.ValidationError(
            f"items[{index}]: '{field_name}' must be a positive integer."
        )
    if parsed <= 0:
        raise serializers.ValidationError(
            f"items[{index}]: '{field_name}' must be > 0."
        )
    return parsed


# ─── Purchase Order Items ─────────────────────────────────


class PurchaseOrderItemSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = PurchaseOrderItem
        fields = [
            "id",
            "product",
            "product_sku",
            "quantity_ordered",
            "quantity_received",
            "unit_cost",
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
            "id",
            "order_number",
            "supplier",
            "status",
            "expected_date",
            "notes",
            "items",
            "total_amount",
            "created_by",
            "approved_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "order_number",
            "organization",
            "created_by",
            "approved_by",
            "created_at",
            "updated_at",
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
            product_id = item.get("product")
            if not product_id:
                raise serializers.ValidationError(
                    f"items[{i}]: 'product' is required."
                )
            try:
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

            _parse_positive_int(item.get("quantity_ordered"), "quantity_ordered", i)
            _parse_non_negative_decimal(item.get("unit_cost"), "unit_cost", i)
        return value

    def create(self, validated_data):
        items_data = validated_data.pop("items")
        request = self.context["request"]
        org = request.user.organization
        year = timezone.now().year
        count = (
            PurchaseOrder.objects.filter(
                organization=org,
                order_number__startswith=f"PO-{year}-",
            ).count()
            + 1
        )
        order_number = f"PO-{year}-{count:04d}"

        po = PurchaseOrder.objects.create(
            organization=org,
            order_number=order_number,
            created_by=request.user,
            **validated_data,
        )
        for index, item in enumerate(items_data):
            PurchaseOrderItem.objects.create(
                purchase_order=po,
                product_id=item["product"],
                quantity_ordered=_parse_positive_int(
                    item.get("quantity_ordered"), "quantity_ordered", index
                ),
                unit_cost=_parse_non_negative_decimal(
                    item.get("unit_cost"), "unit_cost", index
                ),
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
            if not item_id:
                raise serializers.ValidationError(
                    f"items[{i}]: 'purchase_order_item_id' is required."
                )
            _parse_positive_int(entry.get("quantity"), "quantity", i)
        return value

    def validate(self, attrs):
        po = self.context["purchase_order"]
        for i, entry in enumerate(attrs["items"]):
            item = po.items.filter(pk=entry["purchase_order_item_id"]).first()
            if not item:
                raise serializers.ValidationError(
                    f"Item {entry['purchase_order_item_id']} not found on this order."
                )
            qty = _parse_positive_int(entry.get("quantity"), "quantity", i)
            remaining = item.quantity_ordered - item.quantity_received
            if qty > remaining:
                raise serializers.ValidationError(
                    f"Item '{item.product.sku}': receiving {qty} "
                    f"exceeds remaining {remaining}."
                )
        return attrs

    def save(self, **kwargs):
        po = self.context["purchase_order"]
        for i, entry in enumerate(self.validated_data["items"]):
            qty = _parse_positive_int(entry.get("quantity"), "quantity", i)
            item = po.items.get(pk=entry["purchase_order_item_id"])
            item.quantity_received += qty
            item.save()

        all_received = all(
            item.quantity_received >= item.quantity_ordered for item in po.items.all()
        )
        po.status = (
            PurchaseOrder.Status.RECEIVED
            if all_received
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
            "id",
            "product",
            "product_sku",
            "quantity_ordered",
            "unit_price",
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
            "id",
            "order_number",
            "customer_name",
            "customer_email",
            "status",
            "notes",
            "items",
            "total_amount",
            "created_by",
            "fulfilled_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "order_number",
            "organization",
            "created_by",
            "fulfilled_at",
            "created_at",
            "updated_at",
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

            _parse_positive_int(item.get("quantity_ordered"), "quantity_ordered", i)
            _parse_non_negative_decimal(item.get("unit_price"), "unit_price", i)
        return value

    def create(self, validated_data):
        items_data = validated_data.pop("items")
        request = self.context["request"]
        org = request.user.organization
        year = timezone.now().year
        count = (
            SalesOrder.objects.filter(
                organization=org,
                order_number__startswith=f"SO-{year}-",
            ).count()
            + 1
        )
        order_number = f"SO-{year}-{count:04d}"

        so = SalesOrder.objects.create(
            organization=org,
            order_number=order_number,
            created_by=request.user,
            **validated_data,
        )
        for index, item in enumerate(items_data):
            SalesOrderItem.objects.create(
                sales_order=so,
                product_id=item["product"],
                quantity_ordered=_parse_positive_int(
                    item.get("quantity_ordered"), "quantity_ordered", index
                ),
                unit_price=_parse_non_negative_decimal(
                    item.get("unit_price"), "unit_price", index
                ),
            )
        return so