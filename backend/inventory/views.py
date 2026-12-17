from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import LowStockAlert, StockMovement
from .permissions import CanAdjustStock, IsOrgMember
from .serializers import (
    LowStockAlertSerializer,
    StockAdjustmentSerializer,
    StockMovementSerializer,
)


# ─── StockMovement: create + read only (append-only) ─────


@extend_schema_view(
    list=extend_schema(tags=["Inventory"]),
    create=extend_schema(tags=["Inventory"]),
    retrieve=extend_schema(tags=["Inventory"]),
)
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
        if getattr(self, "swagger_fake_view", False):
            return StockMovement.objects.none()

        user = getattr(getattr(self, "request", None), "user", None)
        organization_id = getattr(user, "organization_id", None)
        if organization_id is None:
            return StockMovement.objects.none()

        return (
            StockMovement.objects.filter(organization_id=organization_id)
            .select_related("product", "actor")
        )

    def get_serializer_class(self):
        return StockMovementSerializer

    @extend_schema(
        tags=["Inventory"],
        request=StockAdjustmentSerializer,
        responses={201: StockMovementSerializer},
    )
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


@extend_schema_view(
    list=extend_schema(tags=["Inventory"]),
    retrieve=extend_schema(tags=["Inventory"]),
)
class LowStockAlertViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["status", "product"]
    ordering_fields = ["created_at", "triggered_quantity"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return LowStockAlert.objects.none()

        user = getattr(getattr(self, "request", None), "user", None)
        organization_id = getattr(user, "organization_id", None)
        if organization_id is None:
            return LowStockAlert.objects.none()

        return LowStockAlert.objects.filter(
            organization_id=organization_id
        ).select_related("product")

    def get_serializer_class(self):
        return LowStockAlertSerializer

    @extend_schema(
        tags=["Inventory"],
        responses={200: LowStockAlertSerializer},
    )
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
        alert.save(update_fields=["status", "resolved_at"])
        return Response(LowStockAlertSerializer(alert).data)