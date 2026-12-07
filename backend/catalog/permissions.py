from rest_framework.permissions import BasePermission


class IsOrgMember(BasePermission):
    """User must belong to the same organization as the object."""
    def has_object_permission(self, request, view, obj):
        return obj.organization_id == request.user.organization_id   