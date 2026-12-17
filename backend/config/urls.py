from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
    TokenVerifyView,
)


def api_root(request):
    return JsonResponse(
        {
            "service": "StockPilot API",
            "status": "ok",
            "docs": "/api/docs/",
            "schema": "/api/schema/",
            "api_v1": "/api/v1/",
        }
    )


router = DefaultRouter()

api_v1_patterns = [
    # Authentication (SimpleJWT)
    path("auth/token/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("auth/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("auth/token/verify/", TokenVerifyView.as_view(), name="token_verify"),

    # Feature app routes
    path("organizations/", include("organizations.urls")),
    path("accounts/", include("accounts.urls")),
    path("catalog/", include("catalog.urls")),
    path("inventory/", include("inventory.urls")),
    path("orders/", include("orders.urls")),
    path("reporting/", include("reporting.urls")),

    # Central router fallback
    path("", include(router.urls)),
]

urlpatterns = [
    path("", api_root, name="api-root"),
    path("admin/", admin.site.urls),

    # Versioned REST API
    path("api/v1/", include(api_v1_patterns)),

    # OpenAPI 3 Schema & Interactive Documentation (drf-spectacular)
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="swagger-ui",
    ),
    path(
        "api/redoc/",
        SpectacularRedocView.as_view(url_name="schema"),
        name="redoc",
    ),
]