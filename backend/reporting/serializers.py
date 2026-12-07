from rest_framework import serializers


# ─── Inventory Valuation ──────────────────────────────────

class InventoryValuationItemSerializer(serializers.Serializer):
    """One row in the inventory valuation breakdown."""
    product_id = serializers.IntegerField()
    sku = serializers.CharField()
    name = serializers.CharField()
    quantity_on_hand = serializers.IntegerField()
    cost_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    total_value = serializers.DecimalField(max_digits=14, decimal_places=2)


class InventoryValuationSerializer(serializers.Serializer):
    """GET /reports/inventory-valuation/"""
    total_value = serializers.DecimalField(max_digits=14, decimal_places=2)
    total_units = serializers.IntegerField()
    product_count = serializers.IntegerField()
    items = InventoryValuationItemSerializer(many=True)


# ─── Low Stock ────────────────────────────────────────────

class LowStockItemSerializer(serializers.Serializer):
    """One row in the low-stock report."""
    product_id = serializers.IntegerField()
    sku = serializers.CharField()
    name = serializers.CharField()
    quantity_on_hand = serializers.IntegerField()
    reorder_threshold = serializers.IntegerField()
    deficit = serializers.IntegerField(
        help_text="How far below threshold (threshold - on_hand)."
    )


class LowStockReportSerializer(serializers.Serializer):
    """GET /reports/low-stock/"""
    total_count = serializers.IntegerField()
    items = LowStockItemSerializer(many=True)


# ─── Sales Order Totals ───────────────────────────────────

class SalesOrderTotalsSerializer(serializers.Serializer):
    """GET /reports/sales-orders/?start=YYYY-MM-DD&end=YYYY-MM-DD"""
    period_start = serializers.DateField()
    period_end = serializers.DateField()
    total_orders = serializers.IntegerField()
    total_items = serializers.IntegerField()
    total_revenue = serializers.DecimalField(max_digits=14, decimal_places=2)
    by_status = serializers.DictField(
        child=serializers.IntegerField(),
        help_text='{"DRAFT": 3, "CONFIRMED": 5, "FULFILLED": 12, "CANCELLED": 1}',
    )
    by_product = serializers.ListField(
        child=serializers.DictField(),
        help_text='[{"product_id": 1, "sku": "...", "name": "...", "units_sold": 40, "revenue": 1200.00}, ...]',
    )


# ─── Purchase Order Totals ────────────────────────────────

class PurchaseOrderTotalsSerializer(serializers.Serializer):
    """GET /reports/purchase-orders/?start=YYYY-MM-DD&end=YYYY-MM-DD"""
    period_start = serializers.DateField()
    period_end = serializers.DateField()
    total_orders = serializers.IntegerField()
    total_items = serializers.IntegerField()
    total_spend = serializers.DecimalField(max_digits=14, decimal_places=2)
    by_status = serializers.DictField(
        child=serializers.IntegerField(),
        help_text='{"DRAFT": 2, "APPROVED": 4, "PARTIALLY_RECEIVED": 1, "RECEIVED": 6, "CANCELLED": 0}',
    )
    by_product = serializers.ListField(
        child=serializers.DictField(),
        help_text='[{"product_id": 1, "sku": "...", "name": "...", "units_ordered": 100, "total_cost": 500.00}, ...]',
    )   