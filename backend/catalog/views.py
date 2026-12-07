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



# ─── Product ──────────────────────────────────────────────

class ProductViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["is_active", "unit_of_measure"]
    search_fields = ["sku", "name"]
    ordering_fields = ["name", "created_at", "quantity_on_hand"]

    def get_queryset(self):
        return (
            Product.objects
            .filter(organization=self.request.user.organization)
            .select_related("organization")
        )

    def get_serializer_class(self):
        if self.action == "create":
            return ProductCreateSerializer
        if self.action in ("update", "partial_update"):
            return ProductUpdateSerializer
        return ProductSerializer


# ─── Supplier ─────────────────────────────────────────────

class SupplierViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOrgMember]
    filterset_fields = ["is_active", "payment_terms"]
    search_fields = ["name", "contact_name"]

    def get_queryset(self):
        return (
            Supplier.objects
            .filter(organization=self.request.user.organization)
            .select_related("organization")
        )

    def get_serializer_class(self):
        if self.action == "create":
            return SupplierCreateSerializer
        return SupplierSerializer   