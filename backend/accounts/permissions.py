from rest_framework.permissions import BasePermission
from .models import User


class IsSelfOrAdmin(BasePermission):
    """
    - Any user can update their own profile (name fields).
    - ORG_ADMIN can manage users in their own org.
    - PLATFORM_ADMIN can manage any user.
    """

    def has_permission(self, request, view):
        return bool(request.user and getattr(request.user, "is_authenticated", False))

    def has_object_permission(self, request, view, obj):
        user = request.user
        if not getattr(user, "is_authenticated", False):
            return False
        if view.action == "destroy":
            if user.id == obj.id:
                return False
            if user.role == User.Role.PLATFORM_ADMIN:
                return True
            if user.role == User.Role.ORG_ADMIN:
                return (
                    user.organization_id == obj.organization_id
                    and obj.role != User.Role.PLATFORM_ADMIN
                )
            return False
        if user.id == obj.id:
            return True
        if user.role == User.Role.PLATFORM_ADMIN:
            return True
        if user.role == User.Role.ORG_ADMIN:
            return user.organization_id == obj.organization_id
        return False


class CanAssignRole(BasePermission):
    """Only ORG_ADMIN or PLATFORM_ADMIN can change role/organization or delete users."""

    def has_permission(self, request, view):
        user = request.user
        if not getattr(user, "is_authenticated", False):
            return False
        return getattr(user, "role", None) in (
            User.Role.PLATFORM_ADMIN,
            User.Role.ORG_ADMIN,
        )

    def has_object_permission(self, request, view, obj):
        user = request.user
        if not getattr(user, "is_authenticated", False):
            return False
        if user.role == User.Role.PLATFORM_ADMIN:
            return True
        if user.role == User.Role.ORG_ADMIN:
            return (
                obj.organization_id == user.organization_id
                and obj.role != User.Role.PLATFORM_ADMIN
            )
        return False


class IsOrgAdminOrPlatformAdmin(BasePermission):
    """View-level guard for admin-only collection/approval actions."""

    def has_permission(self, request, view):
        user = request.user
        if not getattr(user, "is_authenticated", False):
            return False
        return getattr(user, "role", None) in (
            User.Role.PLATFORM_ADMIN,
            User.Role.ORG_ADMIN,
        )