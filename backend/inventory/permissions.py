from rest_framework.permissions import BasePermission
from accounts.models import User


class IsOrgMember(BasePermission):
    """User must belong to the same organization as the object."""
    def has_object_permission(self, request, view, obj):
        return obj.organization_id == request.user.organization_id


class CanAdjustStock(BasePermission):
    """Only WAREHOUSE_MANAGER or ORG_ADMIN (or PLATFORM_ADMIN) can adjust stock."""
    message = "Warehouse manager or org admin role required."

    def has_permission(self, request, view):
        return request.user.role in (
            User.Role.PLATFORM_ADMIN,
            User.Role.ORG_ADMIN,
            User.Role.WAREHOUSE_MANAGER,
        )   