from rest_framework import viewsets, permissions
from rest_framework.response import Response
from rest_framework import status
from drf_spectacular.utils import extend_schema, extend_schema_view
from .models import Organization
from .serializers import (
    OrganizationSerializer,
    OrganizationCreateSerializer,
    OrganizationAdminSerializer,
    OrganizationOrgAdminSerializer,
)
from .permissions import IsPlatformAdmin, IsOrgAdminOrPlatformAdmin
from accounts.models import User

@extend_schema_view(
    list=extend_schema(tags=["Organizations"]),
    create=extend_schema(tags=["Organizations"]),
    retrieve=extend_schema(tags=["Organizations"]),
    update=extend_schema(tags=["Organizations"]),
    partial_update=extend_schema(tags=["Organizations"]),
    destroy=extend_schema(tags=["Organizations"]),
)

class OrganizationViewSet(viewsets.ModelViewSet):
    """
    - PLATFORM_ADMIN: full CRUD on any org.
    - ORG_ADMIN: can only PATCH their own org (limited fields).
    - Other roles: read-only access to their own org.
    """

    def get_queryset(self):
        user = self.request.user
        role = getattr(user, "role", None)
        if role == User.Role.PLATFORM_ADMIN:
            return Organization.objects.all()
        organization_id = getattr(user, "organization_id", None)
        return Organization.objects.filter(id=organization_id)

    def get_serializer_class(self):
        if self.action == "create":
            return OrganizationCreateSerializer
        if self.action in ("update", "partial_update"):
            if self.request.user.role == User.Role.PLATFORM_ADMIN:
                return OrganizationAdminSerializer
            return OrganizationOrgAdminSerializer
        return OrganizationSerializer

    def get_permissions(self):
        if self.action == "create":
            return [permissions.IsAuthenticated(), IsPlatformAdmin()]
        if self.action in ("update", "partial_update"):
            return [permissions.IsAuthenticated(), IsOrgAdminOrPlatformAdmin()]
        if self.action in ("destroy",):
            return [permissions.IsAuthenticated(), IsPlatformAdmin()]
        return [permissions.IsAuthenticated()]

    def perform_destroy(self, instance):
        # Only platform admin can destroy; PROTECT on child FKs will
        # raise ProtectedError if users/products still reference it.
        instance.delete()   