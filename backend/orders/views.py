from django.utils import timezone
from rest_framework import viewsets, permissions, status
from rest_framework.response import Response
from rest_framework.decorators import action
from .models import PurchaseOrder, SalesOrder
from .serializers import (
    PurchaseOrderSerializer,
    PurchaseOrderCreateSerializer,
    PurchaseOrderReceiveSerializer,
    SalesOrderSerializer,
    SalesOrderCreateSerializer,
)
from .permissions import (
    IsOrgMember, CanApprovePO, CanReceivePO, CanFulfillSO,
)
from drf_spectacular.utils import extend_schema, extend_schema_view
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
            PurchaseOrder.objects
            .filter(organization_id=organization_id)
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
        po.save()
        return Response(PurchaseOrderSerializer(po).data)

    @action(detail=True, methods=["post"])
    def receive(self, request, pk=None):
        """Record receipt of goods against line items."""
        po = self.get_object()
        if po.status not in (
            PurchaseOrder.Status.APPROVED,
            PurchaseOrder.Status.PARTIALLY_RECEIVED,
        ):
            return Response(
                {"detail": "Cannot receive against this status."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        ser = PurchaseOrderReceiveSerializer(
            data=request.data,
            context={"purchase_order": po},
        )
        ser.is_valid(raise_exception=True)
        updated_po = ser.save()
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
            SalesOrder.objects
            .filter(organization_id=organization_id)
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
        so = self.get_object()
        if so.status != SalesOrder.Status.DRAFT:
            return Response(
                {"detail": "Only DRAFT orders can be confirmed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        so.status = SalesOrder.Status.CONFIRMED
        so.save()
        return Response(SalesOrderSerializer(so).data)

    @action(detail=True, methods=["post"])
    def fulfill(self, request, pk=None):
        so = self.get_object()
        if so.status != SalesOrder.Status.CONFIRMED:
            return Response(
                {"detail": "Only CONFIRMED orders can be fulfilled."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        so.status = SalesOrder.Status.FULFILLED
        so.fulfilled_at = timezone.now()
        so.save()
        return Response(SalesOrderSerializer(so).data)   