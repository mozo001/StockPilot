from django.db import transaction
from django.db.models import F
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, permissions, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from catalog.models import Product

from .models import LowStockAlert, StockMovement
from .permissions import CanAdjustStock, IsOrgMember
from .serializers import (
    LowStockAlertSerializer,
    StockAdjustmentSerializer,
    StockMovementSerializer,
)


class StockReservationSerializer(serializers.Serializer):
    product = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1)


@transaction.atomic
def reserve_product_stock(*, product_id: int, organization_id: int, quantity: int) -> Product:
    product = (
        Product.objects.select_for_update()
        .filter(pk=product_id, organization_id=organization_id)
        .first()
    )
    if product is None:
        raise ValidationError({"product": "Product not found in your organization."})

    available = product.quantity_on_hand - product.reserved_quantity
    if quantity > available:
        raise ValidationError({"quantity": f"Only {available} available to reserve."})

    Product.objects.filter(pk=product.pk).update(
        reserved_quantity=F("reserved_quantity") + quantity
    )
    product.refresh_from_db()
    return product


@transaction.atomic
def release_product_stock(*, product_id: int, organization_id: int, quantity: int) -> Product:
    product = (
        Product.objects.select_for_update()
        .filter(pk=product_id, organization_id=organization_id)
        .first()
    )
    if product is None:
        raise ValidationError({"product": "Product not found in your organization."})

    if quantity > product.reserved_quantity:
        raise ValidationError(
            {"quantity": f"Only {product.reserved_quantity} reserved to release."}
        )

    Product.objects.filter(pk=product.pk).update(
        reserved_quantity=F("reserved_quantity") - quantity
    )
    product.refresh_from_db()
    return product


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

    @extend_schema(
        tags=["Inventory"],
        request=StockReservationSerializer,
        responses={200: {"type": "object"}},
    )
    @action(detail=False, methods=["post"], permission_classes=[CanAdjustStock])
    def reserve(self, request):
        """Reserve available stock for a pending order."""
        organization_id = getattr(request.user, "organization_id", None)
        if organization_id is None:
            raise ValidationError(
                {"organization": "Authenticated user must belong to an organization."}
            )

        ser = StockReservationSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        product = reserve_product_stock(
            product_id=ser.validated_data["product"],
            organization_id=organization_id,
            quantity=ser.validated_data["quantity"],
        )
        return Response(
            {
                "product": product.pk,
                "quantity_on_hand": product.quantity_on_hand,
                "reserved_quantity": product.reserved_quantity,
                "available_quantity": product.available_quantity,
            },
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Inventory"],
        request=StockReservationSerializer,
        responses={200: {"type": "object"}},
    )
    @action(detail=False, methods=["post"], permission_classes=[CanAdjustStock])
    def release(self, request):
        """Release reserved stock back to available inventory."""
        organization_id = getattr(request.user, "organization_id", None)
        if organization_id is None:
            raise ValidationError(
                {"organization": "Authenticated user must belong to an organization."}
            )

        ser = StockReservationSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        product = release_product_stock(
            product_id=ser.validated_data["product"],
            organization_id=organization_id,
            quantity=ser.validated_data["quantity"],
        )
        return Response(
            {
                "product": product.pk,
                "quantity_on_hand": product.quantity_on_hand,
                "reserved_quantity": product.reserved_quantity,
                "available_quantity": product.available_quantity,
            },
            status=status.HTTP_200_OK,
        )

    def perform_create(self, serializer):
        organization = getattr(self.request.user, "organization", None)
        if organization is None:
            raise ValidationError(
                {"organization": "Authenticated user must belong to an organization."}
            )

        product_arg = serializer.validated_data.get("product")
        delta = serializer.validated_data.get("quantity_delta")
        if product_arg is None or delta is None:
            raise ValidationError(
                {"detail": "Both product and quantity_delta are required."}
            )

        with transaction.atomic():
            product = (
                Product.objects.select_for_update()
                .filter(pk=product_arg.pk, organization_id=organization.pk)
                .first()
            )
            if product is None:
                raise ValidationError(
                    {"product": "Product not found in your organization."}
                )

            new_qty = product.quantity_on_hand + delta
            if new_qty < 0:
                raise ValidationError(
                    {"quantity_delta": "Resulting stock cannot be negative."}
                )

            Product.objects.filter(pk=product.pk).update(
                quantity_on_hand=F("quantity_on_hand") + delta
            )

            serializer.save(
                organization=organization,
                actor=self.request.user,
                quantity_after=new_qty,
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