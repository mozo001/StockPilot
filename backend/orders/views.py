from django.db import transaction
from django.db.models import F
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from catalog.models import Product
from inventory.models import StockMovement
from inventory.views import release_product_stock, reserve_product_stock

from .models import PurchaseOrder, SalesOrder
from .permissions import (
    CanApprovePO,
    CanFulfillSO,
    CanReceivePO,
    IsOrgMember,
)
from .serializers import (
    PurchaseOrderCreateSerializer,
    PurchaseOrderReceiveSerializer,
    PurchaseOrderSerializer,
    SalesOrderCreateSerializer,
    SalesOrderSerializer,
)


def _get_order_item_qty(item) -> int:
    qty = getattr(item, "quantity_ordered", None)
    if qty is None:
        qty = item.quantity
    return qty


def _get_purchase_in_movement_type() -> str:
    movement_types = getattr(StockMovement, "MovementType", None)
    for attr in ("PURCHASE_IN", "PO_RECEIVE", "STOCK_IN"):
        if movement_types is not None and hasattr(movement_types, attr):
            return getattr(movement_types, attr)
    return "PURCHASE_IN"


@extend_schema_view(
    list=extend_schema(tags=["Orders"]),
    create=extend_schema(tags=["Orders"]),
    retrieve=extend_schema(tags=["Orders"]),
    update=extend_schema(tags=["Orders"]),
    partial_update=extend_schema(tags=["Orders"]),
    destroy=extend_schema(tags=["Orders"]),
)
# ─── Purchase Order ───────────────────────────────────────


class PurchaseOrderViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["status", "supplier"]
    search_fields = ["order_number", "supplier__name"]
    ordering_fields = ["created_at", "expected_date"]

    def get_queryset(self):
        organization_id = getattr(self.request.user, "organization_id", None)
        return (
            PurchaseOrder.objects.filter(organization_id=organization_id)
            .select_related("supplier", "created_by", "approved_by")
            .prefetch_related("items__product")
        )

    def get_serializer_class(self):
        if self.action == "create":
            return PurchaseOrderCreateSerializer
        return PurchaseOrderSerializer

    def get_permissions(self):
        if self.action == "approve":
            return [permissions.IsAuthenticated(), IsOrgMember(), CanApprovePO()]
        if self.action == "receive":
            return [permissions.IsAuthenticated(), IsOrgMember(), CanReceivePO()]
        return [permissions.IsAuthenticated(), IsOrgMember()]

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        po = self.get_object()
        if po.status != PurchaseOrder.Status.DRAFT:
            return Response(
                {"detail": "Only DRAFT orders can be approved."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        po.status = PurchaseOrder.Status.APPROVED
        po.approved_by = request.user
        po.save(update_fields=["status", "approved_by"])
        return Response(PurchaseOrderSerializer(po).data)

    @action(detail=True, methods=["post"])
    def receive(self, request, pk=None):
        """Record receipt of goods against line items and update stock on-hand."""
        organization_id = getattr(self.request.user, "organization_id", None)
        if organization_id is None:
            raise ValidationError(
                {"organization": "Authenticated user must belong to an organization."}
            )

        with transaction.atomic():
            po = (
                PurchaseOrder.objects.filter(pk=pk, organization_id=organization_id)
                .select_for_update()
                .first()
            )
            if po is None:
                return Response(
                    {"detail": "Not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if po.status not in (
                PurchaseOrder.Status.APPROVED,
                PurchaseOrder.Status.PARTIALLY_RECEIVED,
            ):
                return Response(
                    {"detail": "Cannot receive against this status."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            previous_received = {
                item.pk: int(getattr(item, "quantity_received", 0) or 0)
                for item in po.items.all()
            }

            ser = PurchaseOrderReceiveSerializer(
                data=request.data,
                context={"purchase_order": po, "request": request},
            )
            ser.is_valid(raise_exception=True)
            updated_po = ser.save()

            movement_type = _get_purchase_in_movement_type()
            for item in updated_po.items.select_related("product"):
                prev_qty = previous_received.get(item.pk, 0)
                curr_qty = int(getattr(item, "quantity_received", 0) or 0)
                delta = curr_qty - prev_qty
                if delta <= 0:
                    continue

                product = (
                    Product.objects.select_for_update()
                    .filter(pk=item.product_id, organization_id=organization_id)
                    .first()
                )
                if product is None:
                    raise ValidationError(
                        {"product": f"Product {item.product_id} not found in organization."}
                    )

                Product.objects.filter(pk=product.pk).update(
                    quantity_on_hand=F("quantity_on_hand") + delta
                )
                product.refresh_from_db(fields=["quantity_on_hand"])

                StockMovement.objects.create(
                    organization_id=organization_id,
                    product=product,
                    movement_type=movement_type,
                    quantity_delta=delta,
                    quantity_after=product.quantity_on_hand,
                    reference_type="PURCHASE_ORDER",
                    reference_id=str(updated_po.order_number or updated_po.pk),
                    actor=request.user,
                    reason=f"Received purchase order #{updated_po.pk}",
                )

        updated_po.refresh_from_db()
        return Response(PurchaseOrderSerializer(updated_po).data)


# ─── Sales Order ──────────────────────────────────────────


class SalesOrderViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["status"]
    search_fields = ["order_number", "customer_name"]
    ordering_fields = ["created_at", "updated_at"]

    def get_queryset(self):
        organization_id = getattr(self.request.user, "organization_id", None)
        return (
            SalesOrder.objects.filter(organization_id=organization_id)
            .select_related("created_by")
            .prefetch_related("items__product")
        )

    def get_serializer_class(self):
        if self.action == "create":
            return SalesOrderCreateSerializer
        return SalesOrderSerializer

    def get_permissions(self):
        if self.action == "fulfill":
            return [permissions.IsAuthenticated(), IsOrgMember(), CanFulfillSO()]
        return [permissions.IsAuthenticated(), IsOrgMember()]

    @action(detail=True, methods=["post"])
    def confirm(self, request, pk=None):
        organization_id = getattr(self.request.user, "organization_id", None)
        if organization_id is None:
            raise ValidationError(
                {"organization": "Authenticated user must belong to an organization."}
            )

        with transaction.atomic():
            so = (
                SalesOrder.objects.filter(pk=pk, organization_id=organization_id)
                .select_for_update()
                .first()
            )
            if so is None:
                return Response(
                    {"detail": "Not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if so.status != SalesOrder.Status.DRAFT:
                return Response(
                    {"detail": "Only DRAFT orders can be confirmed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            line_items = list(so.items.select_related("product"))
            reserved_items = []
            try:
                for item in line_items:
                    qty = _get_order_item_qty(item)
                    reserve_product_stock(
                        product_id=item.product_id,
                        organization_id=organization_id,
                        quantity=qty,
                    )
                    reserved_items.append((item.product_id, qty))
            except Exception:
                for product_id, qty in reserved_items:
                    release_product_stock(
                        product_id=product_id,
                        organization_id=organization_id,
                        quantity=qty,
                    )
                raise

            so.status = SalesOrder.Status.CONFIRMED
            so.save(update_fields=["status"])

        so.refresh_from_db()
        return Response(SalesOrderSerializer(so).data)

    @action(detail=True, methods=["post"])
    def fulfill(self, request, pk=None):
        organization_id = getattr(self.request.user, "organization_id", None)
        if organization_id is None:
            raise ValidationError(
                {"organization": "Authenticated user must belong to an organization."}
            )

        with transaction.atomic():
            so = (
                SalesOrder.objects.filter(pk=pk, organization_id=organization_id)
                .select_for_update()
                .first()
            )
            if so is None:
                return Response(
                    {"detail": "Not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if so.status != SalesOrder.Status.CONFIRMED:
                return Response(
                    {"detail": "Only CONFIRMED orders can be fulfilled."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            line_items = list(so.items.select_related("product"))
            for item in line_items:
                qty = _get_order_item_qty(item)
                product = (
                    Product.objects.select_for_update()
                    .filter(pk=item.product_id, organization_id=organization_id)
                    .first()
                )
                if product is None:
                    raise ValidationError(
                        {"product": f"Product {item.product_id} not found in organization."}
                    )
                if product.reserved_quantity < qty:
                    raise ValidationError(
                        {
                            "quantity": (
                                f"Reserved stock ({product.reserved_quantity}) is less than "
                                f"order quantity ({qty}) for product #{product.pk}."
                            )
                        }
                    )
                if product.quantity_on_hand < qty:
                    raise ValidationError(
                        {
                            "quantity": (
                                f"On-hand stock ({product.quantity_on_hand}) is less than "
                                f"order quantity ({qty}) for product #{product.pk}."
                            )
                        }
                    )

                new_on_hand = product.quantity_on_hand - qty
                Product.objects.filter(pk=product.pk).update(
                    reserved_quantity=F("reserved_quantity") - qty,
                    quantity_on_hand=F("quantity_on_hand") - qty,
                )

                movement_type = getattr(
                    getattr(StockMovement, "MovementType", None),
                    "SALE_OUT",
                    "SALE_OUT",
                )
                StockMovement.objects.create(
                    organization_id=organization_id,
                    product=product,
                    movement_type=movement_type,
                    quantity_delta=-qty,
                    quantity_after=new_on_hand,
                    reference_type="SALES_ORDER",
                    reference_id=str(so.order_number or so.pk),
                    actor=request.user,
                    reason=f"Fulfilled sales order #{so.pk}",
                )

            so.status = SalesOrder.Status.FULFILLED
            so.fulfilled_at = timezone.now()
            so.save(update_fields=["status", "fulfilled_at"])

        so.refresh_from_db()
        return Response(SalesOrderSerializer(so).data)