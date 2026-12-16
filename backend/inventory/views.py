from django.utils import timezone
from rest_framework import viewsets, permissions, status
from rest_framework.response import Response
from rest_framework.decorators import action
from .models import StockMovement, LowStockAlert
from rest_framework import mixins, viewsets
from .serializers import (
    StockMovementSerializer,
    StockAdjustmentSerializer,
    LowStockAlertSerializer,
)
from .permissions import IsOrgMember, CanAdjustStock
from drf_spectacular.utils import extend_schema, extend_schema_view

@extend_schema_view(
    list=extend_schema(tags=["Inventory"]),
    create=extend_schema(tags=["Inventory"]),
    retrieve=extend_schema(tags=["Inventory"]),
    update=extend_schema(tags=["Inventory"]),
    partial_update=extend_schema(tags=["Inventory"]),
    destroy=extend_schema(tags=["Inventory"]),
)

# ─── StockMovement: create + read only (append-only) ─────

class StockMovementViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """No Update or Destroy — ledger is immutable."""
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["movement_type", "product"]
    search_fields = ["product__sku", "product__name", "reference_id"]
    ordering_fields = ["created_at", "quantity_delta"]

    def get_queryset(self):
        organization_id = getattr(self.request.user, "organization_id", None)
        if organization_id is None:
            return StockMovement.objects.none()
        return (
            StockMovement.objects
            .filter(organization_id=organization_id)
            .select_related("product", "actor")
        )

    def get_serializer_class(self):
        return StockMovementSerializer

    @action(detail=False, methods=["post"], permission_classes=[CanAdjustStock])
    def adjust(self, request):
        """Manual stock adjustment endpoint."""
        ser = StockAdjustmentSerializer(
            data=request.data, context={"request": request}
        )
        ser.is_valid(raise_exception=True)
        movement = ser.save()
        return Response(
            StockMovementSerializer(movement).data,
            status=status.HTTP_201_CREATED,
        )


# ─── LowStockAlert ────────────────────────────────────────

class LowStockAlertViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["status", "product"]
    ordering_fields = ["created_at", "triggered_quantity"]

    def get_queryset(self):
        organization_id = getattr(self.request.user, "organization_id", None)
        if organization_id is None:
            return LowStockAlert.objects.none()
        return (
            LowStockAlert.objects
            .filter(organization_id=organization_id)
            .select_related("product")
        )

    def get_serializer_class(self):
        return LowStockAlertSerializer

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        """Manually mark an alert as resolved."""
        alert = self.get_object()
        if alert.status == LowStockAlert.Status.RESOLVED:
            return Response(
                {"detail": "Already resolved."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        alert.status = LowStockAlert.Status.RESOLVED
        alert.resolved_at = timezone.now()
        alert.save()
        return Response(LowStockAlertSerializer(alert).data)   