from rest_framework import permissions, viewsets
from drf_spectacular.utils import extend_schema, extend_schema_view
from accounts.models import User
from .models import Organization
from .permissions import IsOrgAdminOrPlatformAdmin, IsPlatformAdmin
from .serializers import (
    OrganizationAdminSerializer,
    OrganizationCreateSerializer,
    OrganizationOrgAdminSerializer,
    OrganizationSerializer,
)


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
        if getattr(self, "swagger_fake_view", False):
            return Organization.objects.none()

        request = getattr(self, "request", None)
        user = getattr(request, "user", None)
        if not user or not getattr(user, "is_authenticated", False):
            return Organization.objects.none()

        role = getattr(user, "role", None)
        if role == User.Role.PLATFORM_ADMIN:
            return Organization.objects.all()

        organization_id = getattr(user, "organization_id", None)
        if organization_id is None:
            return Organization.objects.none()

        return Organization.objects.filter(id=organization_id)

    def get_serializer_class(self):
        if self.action == "create":
            return OrganizationCreateSerializer

        if self.action in ("update", "partial_update"):
            request = getattr(self, "request", None)
            user = getattr(request, "user", None)
            role = getattr(user, "role", None)
            if role == User.Role.PLATFORM_ADMIN:
                return OrganizationAdminSerializer
            return OrganizationOrgAdminSerializer

        return OrganizationSerializer

    def get_permissions(self):
        if self.action == "create":
            return [permissions.IsAuthenticated(), IsPlatformAdmin()]
        if self.action in ("update", "partial_update"):
            return [permissions.IsAuthenticated(), IsOrgAdminOrPlatformAdmin()]
        if self.action == "destroy":
            return [permissions.IsAuthenticated(), IsPlatformAdmin()]
        return [permissions.IsAuthenticated()]

    def perform_destroy(self, instance):
        # Only platform admin can destroy; PROTECT on child FKs will
        # raise ProtectedError if users/products still reference it.
        instance.delete()