from decimal import Decimal
from django.db.models import Sum, Count, Q
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status
from django.utils.dateparse import parse_date
from django.db.models import F as models_F   
from catalog.models import Product
from orders.models import PurchaseOrder, PurchaseOrderItem, SalesOrder, SalesOrderItem
from .serializers import (
    InventoryValuationSerializer,
    LowStockReportSerializer,
    SalesOrderTotalsSerializer,
    PurchaseOrderTotalsSerializer,
)
from drf_spectacular.utils import extend_schema

@extend_schema(tags=["Reporting"], responses={200: dict})
def _parse_date_range(request):
    """Extract start/end from query params, default to current month."""
    today = timezone.now().date()
    start = parse_date(request.query_params.get("start", "")) or today.replace(day=1)
    end = parse_date(request.query_params.get("end", "")) or today
    return start, end


class InventoryValuationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        org = request.user.organization
        products = Product.objects.filter(
            organization=org, is_active=True
        ).annotate(
            total_value=Sum("quantity_on_hand") * 0  # placeholder, computed below
        )

        items = []
        total_value = Decimal("0")
        total_units = 0

        for p in Product.objects.filter(organization=org, is_active=True):
            value = p.quantity_on_hand * p.cost_price
            total_value += value
            total_units += p.quantity_on_hand
            items.append({
                "product_id": p.id,
                "sku": p.sku,
                "name": p.name,
                "quantity_on_hand": p.quantity_on_hand,
                "cost_price": p.cost_price,
                "total_value": value,
            })

        data = {
            "total_value": total_value,
            "total_units": total_units,
            "product_count": len(items),
            "items": items,
        }
        return Response(InventoryValuationSerializer(data).data)


class LowStockReportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        org = request.user.organization
        products = Product.objects.filter(
            organization=org,
            is_active=True,
            quantity_on_hand__lte=models_F("reorder_threshold"),
        )

        items = []
        for p in products:
            items.append({
                "product_id": p.id,
                "sku": p.sku,
                "name": p.name,
                "quantity_on_hand": p.quantity_on_hand,
                "reorder_threshold": p.reorder_threshold,
                "deficit": p.reorder_threshold - p.quantity_on_hand,
            })

        data = {
            "total_count": len(items),
            "items": items,
        }
        return Response(LowStockReportSerializer(data).data)


class SalesOrderTotalsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        org = request.user.organization
        start, end = _parse_date_range(request)

        orders = SalesOrder.objects.filter(
            organization=org,
            created_at__date__gte=start,
            created_at__date__lte=end,
        )

        total_orders = orders.count()
        by_status = {}
        for s in SalesOrder.Status.choices:
            by_status[s[0]] = orders.filter(status=s[0]).count()

        # Aggregate by product
        product_agg = (
            SalesOrderItem.objects
            .filter(sales_order__organization=org, sales_order__created_at__date__gte=start, sales_order__created_at__date__lte=end)
            .values("product_id", "product__sku", "product__name")
            .annotate(
                units_sold=Sum("quantity_ordered"),
                revenue=Sum(
                    # quantity_ordered * unit_price
                ),
            )
            .order_by("-revenue")
        )

        # Compute revenue manually (Django can't do F * F in Sum easily)
        from django.db.models import F, ExpressionWrapper, DecimalField
        product_agg = (
            SalesOrderItem.objects
            .filter(
                sales_order__organization=org,
                sales_order__created_at__date__gte=start,
                sales_order__created_at__date__lte=end,
            )
            .values("product_id", "product__sku", "product__name")
            .annotate(
                units_sold=Sum("quantity_ordered"),
                revenue=Sum(
                    ExpressionWrapper(
                        F("quantity_ordered") * F("unit_price"),
                        output_field=DecimalField(max_digits=14, decimal_places=2),
                    )
                ),
            )
            .order_by("-revenue")
        )

        by_product = [
            {
                "product_id": row["product_id"],
                "sku": row["product__sku"],
                "name": row["product__name"],
                "units_sold": row["units_sold"],
                "revenue": row["revenue"],
            }
            for row in product_agg
        ]

        total_items = sum(r["units_sold"] for r in by_product)
        total_revenue = sum(r["revenue"] for r in by_product)

        data = {
            "period_start": start,
            "period_end": end,
            "total_orders": total_orders,
            "total_items": total_items,
            "total_revenue": total_revenue,
            "by_status": by_status,
            "by_product": by_product,
        }
        return Response(SalesOrderTotalsSerializer(data).data)


class PurchaseOrderTotalsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        org = request.user.organization
        start, end = _parse_date_range(request)

        orders = PurchaseOrder.objects.filter(
            organization=org,
            created_at__date__gte=start,
            created_at__date__lte=end,
        )

        total_orders = orders.count()
        by_status = {}
        for s in PurchaseOrder.Status.choices:
            by_status[s[0]] = orders.filter(status=s[0]).count()

        from django.db.models import F, ExpressionWrapper, DecimalField
        product_agg = (
            PurchaseOrderItem.objects
            .filter(
                purchase_order__organization=org,
                purchase_order__created_at__date__gte=start,
                purchase_order__created_at__date__lte=end,
            )
            .values("product_id", "product__sku", "product__name")
            .annotate(
                units_ordered=Sum("quantity_ordered"),
                total_cost=Sum(
                    ExpressionWrapper(
                        F("quantity_ordered") * F("unit_cost"),
                        output_field=DecimalField(max_digits=14, decimal_places=2),
                    )
                ),
            )
            .order_by("-total_cost")
        )

        by_product = [
            {
                "product_id": row["product_id"],
                "sku": row["product__sku"],
                "name": row["product__name"],
                "units_ordered": row["units_ordered"],
                "total_cost": row["total_cost"],
            }
            for row in product_agg
        ]

        total_items = sum(r["units_ordered"] for r in by_product)
        total_spend = sum(r["total_cost"] for r in by_product)

        data = {
            "period_start": start,
            "period_end": end,
            "total_orders": total_orders,
            "total_items": total_items,
            "total_spend": total_spend,
            "by_status": by_status,
            "by_product": by_product,
        }
        return Response(PurchaseOrderTotalsSerializer(data).data)   