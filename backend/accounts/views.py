from typing import cast
from config.schema import tagged_viewset_schema
from django.db import models
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken

from .models import DeactivationRequest, User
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

    def _is_admin(self, user: User) -> bool:
        return user.role in (User.Role.ORG_ADMIN, User.Role.PLATFORM_ADMIN)

    def get_queryset(self):
        if self._is_schema_or_anon():
            return User.objects.none()
        user = cast(User, self.request.user)
        base_qs = User.objects.select_related("organization")

        if user.role == User.Role.PLATFORM_ADMIN:
            return base_qs
        if user.role == User.Role.ORG_ADMIN:
            return base_qs.filter(organization=user.organization)
        if user.role == User.Role.WAREHOUSE_MANAGER:
            # Exposes admins in the org + sales operators for approval requests;
            # auditors and other non-admin users are excluded.
            return base_qs.filter(organization=user.organization).filter(
                models.Q(role__in=[User.Role.ORG_ADMIN, User.Role.PLATFORM_ADMIN])
                | models.Q(role=User.Role.SALES_OPERATOR)
                | models.Q(pk=user.pk)
            )
        return base_qs.filter(pk=user.pk)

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
            if str(request_user.id) != str(self.kwargs.get("pk")) or self._is_admin(
                request_user
            ):
                return UserAdminUpdateSerializer
            return UserUpdateSerializer
        return UserSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["request"] = self.request
        return context

    def partial_update(self, request, *args, **kwargs):
        actor = cast(User, request.user)
        target = self.get_object()
        if not self._is_admin(actor) and "is_active" in request.data:
            return Response(
                {"detail": "Only an administrator can change account active status directly."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not self._is_admin(actor) and "role" in request.data:
            return Response(
                {"detail": "Only an administrator can change user roles."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        actor = cast(User, request.user)
        if not self._is_admin(actor):
            return Response(
                {"detail": "Only an administrator can permanently delete accounts."},
                status=status.HTTP_403_FORBIDDEN,
            )
        target = self.get_object()
        if target.pk == actor.pk:
            return Response(
                {"detail": "You cannot delete your own account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if actor.role == User.Role.ORG_ADMIN and target.organization_id != actor.organization_id:
            return Response(
                {"detail": "Cannot delete a user from another organization."},
                status=status.HTTP_403_FORBIDDEN,
            )
        target.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ─── Custom actions ────────────────────────────────────

    @action(
        detail=False,
        methods=["post"],
        permission_classes=[permissions.AllowAny],
        serializer_class=RegisterSerializer,
    )
    def register(self, request):
        serializer = RegisterSerializer(data=request.data, context={"request": request})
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

    @action(detail=True, methods=["post"], url_path="request-deactivate")
    def request_deactivate(self, request, pk=None):
        """Warehouse manager requests admin approval to deactivate a SALES_OPERATOR."""
        actor = cast(User, request.user)
        if actor.role != User.Role.WAREHOUSE_MANAGER:
            return Response(
                {"detail": "Only a warehouse manager can request sales operator deactivation."},
                status=status.HTTP_403_FORBIDDEN,
            )
        target = self.get_object()
        if (
            target.role != User.Role.SALES_OPERATOR
            or target.organization_id != actor.organization_id
        ):
            return Response(
                {"detail": "Target must be a SALES_OPERATOR in your organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not target.is_active:
            return Response(
                {"detail": "Account is already inactive."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = DeactivationRequest.objects.filter(
            target=target,
            organization=actor.organization,
            status="PENDING",
        ).first()
        if existing:
            return Response(
                {
                    "id": existing.id,
                    "target": existing.target_id,
                    "target_email": target.email,
                    "requested_by_email": existing.requested_by.email,
                    "reason": existing.reason,
                    "status": existing.status,
                },
                status=status.HTTP_200_OK,
            )

        reason = str(request.data.get("reason") or "Requested by warehouse manager").strip()
        req_obj = DeactivationRequest.objects.create(
            target=target,
            requested_by=actor,
            organization=actor.organization,
            reason=reason,
            status="PENDING",
        )
        return Response(
            {
                "id": req_obj.id,
                "target": req_obj.target_id,
                "target_email": target.email,
                "requested_by_email": actor.email,
                "reason": req_obj.reason,
                "status": req_obj.status,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=["get"], url_path="deactivation-requests")
    def deactivation_requests(self, request):
        """Admins list pending deactivation requests for their organization."""
        actor = cast(User, request.user)
        if not self._is_admin(actor):
            return Response(
                {"detail": "Only administrators can view deactivation requests."},
                status=status.HTTP_403_FORBIDDEN,
            )
        qs = DeactivationRequest.objects.select_related("target", "requested_by")
        if actor.role == User.Role.ORG_ADMIN:
            qs = qs.filter(organization=actor.organization)
        rows = [
            {
                "id": r.id,
                "target": r.target_id,
                "target_email": r.target.email,
                "requested_by_email": r.requested_by.email,
                "reason": r.reason,
                "status": r.status,
            }
            for r in qs.order_by("-created_at")
        ]
        return Response(rows)

    @action(
        detail=False,
        methods=["post"],
        url_path=r"deactivation-requests/(?P<request_id>[^/.]+)/approve",
    )
    def approve_deactivation(self, request, request_id=None):
        actor = cast(User, request.user)
        if not self._is_admin(actor):
            return Response(
                {"detail": "Only administrators can approve deactivation requests."},
                status=status.HTTP_403_FORBIDDEN,
            )
        qs = DeactivationRequest.objects.select_related("target")
        if actor.role == User.Role.ORG_ADMIN:
            qs = qs.filter(organization=actor.organization)
        req_obj = qs.filter(pk=request_id, status="PENDING").first()
        if not req_obj:
            return Response(
                {"detail": "Pending deactivation request not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        req_obj.target.is_active = False
        req_obj.target.save(update_fields=["is_active"])
        req_obj.status = "APPROVED"
        req_obj.reviewed_by = actor
        req_obj.reviewed_at = timezone.now()
        req_obj.save(update_fields=["status", "reviewed_by", "reviewed_at"])
        return Response({"detail": f"Deactivated {req_obj.target.email}."})

    @action(
        detail=False,
        methods=["post"],
        url_path=r"deactivation-requests/(?P<request_id>[^/.]+)/reject",
    )
    def reject_deactivation(self, request, request_id=None):
        actor = cast(User, request.user)
        if not self._is_admin(actor):
            return Response(
                {"detail": "Only administrators can reject deactivation requests."},
                status=status.HTTP_403_FORBIDDEN,
            )
        qs = DeactivationRequest.objects.all()
        if actor.role == User.Role.ORG_ADMIN:
            qs = qs.filter(organization=actor.organization)
        req_obj = qs.filter(pk=request_id, status="PENDING").first()
        if not req_obj:
            return Response(
                {"detail": "Pending deactivation request not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        req_obj.status = "REJECTED"
        req_obj.reviewed_by = actor
        req_obj.reviewed_at = timezone.now()
        req_obj.save(update_fields=["status", "reviewed_by", "reviewed_at"])
        return Response({"detail": "Deactivation request rejected."})