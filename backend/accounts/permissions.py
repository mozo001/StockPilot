from rest_framework.permissions import BasePermission
from .models import User


class IsSelfOrAdmin(BasePermission):
    """
    - Any user can update their own profile (name fields).
    - ORG_ADMIN can manage users in their own org.
    - PLATFORM_ADMIN can manage any user.
    """
    def has_object_permission(self, request, view, obj):
        user = request.user
        if user.id == obj.id:
            return True
        if user.role == User.Role.PLATFORM_ADMIN:
            return True
        if user.role == User.Role.ORG_ADMIN:
            return (
                user.organization_id == obj.organization_id
            )
        return False


class CanAssignRole(BasePermission):
    """Only ORG_ADMIN or PLATFORM_ADMIN can change role/organization."""
    def has_permission(self, request, view):
        return request.user.role in (
            User.Role.PLATFORM_ADMIN,
            User.Role.ORG_ADMIN,
        )

    def has_object_permission(self, request, view, obj):
        if request.user.role == User.Role.PLATFORM_ADMIN:
            return True
        # ORG_ADMIN can only manage users in their own org
        if request.user.role == User.Role.ORG_ADMIN:
            return (
                obj.organization_id == request.user.organization_id
                and obj.role != User.Role.PLATFORM_ADMIN  # can't touch platform admins
            )
        return False   