from rest_framework import viewsets, permissions
from .permissions import IsOrgMember   
from .models import Product, Supplier
from .serializers import (
    ProductCreateSerializer,
    ProductUpdateSerializer,
    ProductSerializer,
    SupplierCreateSerializer,
    SupplierSerializer,
)
from django.db.models.deletion import ProtectedError
from rest_framework import permissions, status, viewsets
from rest_framework.response import Response

from drf_spectacular.utils import extend_schema, extend_schema_view

@extend_schema_view(
    list=extend_schema(tags=["Catalog"]),
    create=extend_schema(tags=["Catalog"]),
    retrieve=extend_schema(tags=["Catalog"]),
    update=extend_schema(tags=["Catalog"]),
    partial_update=extend_schema(tags=["Catalog"]),
    destroy=extend_schema(tags=["Catalog"]),
)

# ─── Product ──────────────────────────────────────────────
class ProductViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["is_active", "unit_of_measure"]
    search_fields = ["sku", "name"]
    ordering_fields = ["name", "created_at", "quantity_on_hand"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Product.objects.none()
        organization = getattr(self.request.user, "organization", None)
        return (
            Product.objects
            .filter(organization=organization)
            .select_related("organization")
        )

    def get_serializer_class(self):
        if self.action == "create":
            return ProductCreateSerializer
        if self.action in ("update", "partial_update"):
            return ProductUpdateSerializer
        return ProductSerializer

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        try:
            self.perform_destroy(instance)
        except ProtectedError:
            return Response(
            {
                "detail": (
                    "Cannot delete this product because it is referenced by "
                    "inventory stock movements or orders. Set is_active=false "
                    "to deactivate it instead."
                )
            },
            status=status.HTTP_409_CONFLICT,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
# ─── Supplier ─────────────────────────────────────────────

class SupplierViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["is_active", "payment_terms"]
    search_fields = ["name", "contact_name"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False) or not getattr(
            self.request.user, "is_authenticated", False
        ):
            return Supplier.objects.none()
        organization = getattr(self.request.user, "organization", None)
        return Supplier.objects.filter(organization=organization)

    def get_serializer_class(self):
        if self.action == "create":
            return SupplierCreateSerializer
        return SupplierSerializer   