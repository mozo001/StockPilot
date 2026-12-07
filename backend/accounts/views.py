from rest_framework import viewsets, permissions, status
from rest_framework.response import Response
from rest_framework.decorators import action
from .models import User
from .serializers import (
    UserSerializer,
    UserCreateSerializer,
    UserUpdateSerializer,
    UserAdminUpdateSerializer,
    PasswordResetSerializer,
    AdminPasswordResetSerializer,
)
from .permissions import IsSelfOrAdmin, CanAssignRole


class UserViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if user.role == User.Role.PLATFORM_ADMIN:
            return User.objects.all().select_related("organization")
        return (
            User.objects
            .filter(organization=user.organization)
            .select_related("organization")
        )

    def get_permissions(self):
        if self.action in ("create",):
            return [permissions.IsAuthenticated(), CanAssignRole()]
        if self.action in ("update", "partial_update", "destroy"):
            return [permissions.IsAuthenticated(), IsSelfOrAdmin(), CanAssignRole()]
        return [permissions.IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action in ("update", "partial_update"):
            # Admin managing someone else → full fields
            if (
                self.request.user.id != self.kwargs.get("pk")
                or self.request.user.role in (
                    User.Role.PLATFORM_ADMIN,
                    User.Role.ORG_ADMIN,
                )
            ):
                return UserAdminUpdateSerializer
            return UserUpdateSerializer
        return UserSerializer

    def perform_destroy(self, instance):
        # Soft-delete: deactivate instead of hard delete
        instance.is_active = False
        instance.save()

    # ─── Custom actions ────────────────────────────────────

    @action(detail=False, methods=["post"])
    def reset_own_password(self, request):
        ser = PasswordResetSerializer(
            data=request.data, context={"request": request}
        )
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response({"detail": "Password updated."})

    @action(detail=True, methods=["post"], permission_classes=[CanAssignRole])
    def reset_password(self, request, pk=None):
        """Admin resets another user's password."""
        target = self.get_object()
        ser = AdminPasswordResetSerializer(
            data=request.data, context={"target_user": target}
        )
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response({"detail": f"Password reset for {target.email}."})   