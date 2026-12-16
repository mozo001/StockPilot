from typing import cast
from drf_spectacular.utils import extend_schema, extend_schema_view
from config.schema import tagged_viewset_schema
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken



from .models import User
from .permissions import CanAssignRole, IsSelfOrAdmin
from .serializers import (
    AdminPasswordResetSerializer,
    PasswordResetSerializer,
    RegisterSerializer, 
    UserAdminUpdateSerializer,
    UserCreateSerializer,
    UserSerializer,
    UserUpdateSerializer,
)

@tagged_viewset_schema(
    "Accounts",
    register=extend_schema(
        tags=["Accounts"],
        auth=[],
        request=RegisterSerializer,
        responses={201: UserSerializer},
    ),
    me=extend_schema(tags=["Accounts"]),
    reset_own_password=extend_schema(tags=["Accounts"]),
    reset_password=extend_schema(tags=["Accounts"]),
)
class UserViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]

    def _is_schema_or_anon(self) -> bool:
        return bool(
            getattr(self, "swagger_fake_view", False)
            or not getattr(self.request.user, "is_authenticated", False)
        )

    def get_queryset(self):
        if self._is_schema_or_anon():
            return User.objects.none()
        user = cast(User, self.request.user)
        if user.role == User.Role.PLATFORM_ADMIN:
            return User.objects.all().select_related("organization")
        return (
            User.objects.filter(organization=user.organization).select_related(
                "organization"
            )
        )

    def get_permissions(self):
        if self.action == "register":
            return [permissions.AllowAny()]
        if self.action == "create":
            return [permissions.IsAuthenticated(), CanAssignRole()]
        if self.action in ("update", "partial_update", "destroy"):
            return [permissions.IsAuthenticated(), IsSelfOrAdmin(), CanAssignRole()]
        return [permissions.IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == "register":
            return RegisterSerializer
        if self.action == "create":
            return UserCreateSerializer
        if self.action in ("update", "partial_update"):
            if self._is_schema_or_anon():
                return UserUpdateSerializer
            request_user = cast(User, self.request.user)
            # Admin managing someone else -> full fields
            if (
                str(request_user.id) != str(self.kwargs.get("pk"))
                or request_user.role
                in (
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

    @action(
        detail=False,
        methods=["post"],
        permission_classes=[permissions.AllowAny],
        serializer_class=RegisterSerializer,
    )
    def register(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": UserSerializer(user, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=["get"])
    def me(self, request):
        return Response(UserSerializer(request.user, context={"request": request}).data)

    @action(detail=False, methods=["post"])
    def reset_own_password(self, request):
        ser = PasswordResetSerializer(data=request.data, context={"request": request})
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