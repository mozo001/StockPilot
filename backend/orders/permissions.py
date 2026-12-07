from rest_framework.permissions import BasePermission
from accounts.models import User


class IsOrgMember(BasePermission):
    """User must belong to the same organization as the object."""
    def has_object_permission(self, request, view, obj):
        return obj.organization_id == request.user.organization_id


class CanApprovePO(BasePermission):
    """Only ORG_ADMIN or PLATFORM_ADMIN can approve purchase orders."""
    message = "Org admin or platform admin role required."

    def has_permission(self, request, view):
        return request.user.role in (
            User.Role.PLATFORM_ADMIN,
            User.Role.ORG_ADMIN,
        )


class CanReceivePO(BasePermission):
    """WAREHOUSE_MANAGER, ORG_ADMIN, or PLATFORM_ADMIN can receive goods."""
    message = "Warehouse manager or org admin role required."

    def has_permission(self, request, view):
        return request.user.role in (
            User.Role.PLATFORM_ADMIN,
            User.Role.ORG_ADMIN,
            User.Role.WAREHOUSE_MANAGER,
        )


class CanFulfillSO(BasePermission):
    """SALES_OPERATOR, ORG_ADMIN, or PLATFORM_ADMIN can fulfill sales orders."""
    message = "Sales operator or org admin role required."

    def has_permission(self, request, view):
        return request.user.role in (
            User.Role.PLATFORM_ADMIN,
            User.Role.ORG_ADMIN,
            User.Role.SALES_OPERATOR,
        )   