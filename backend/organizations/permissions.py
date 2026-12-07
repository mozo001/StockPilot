from rest_framework.permissions import BasePermission
from accounts.models import User


class IsPlatformAdmin(BasePermission):
    message = "Platform admin role required."

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and request.user.role == User.Role.PLATFORM_ADMIN
        )


class IsOrgAdminOrPlatformAdmin(BasePermission):
    message = "Organization admin role required."

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and request.user.role in (
                User.Role.PLATFORM_ADMIN,
                User.Role.ORG_ADMIN,
            )
        )

    def has_object_permission(self, request, view, obj):
        if request.user.role == User.Role.PLATFORM_ADMIN:
            return True
        return obj.id == request.user.organization_id   