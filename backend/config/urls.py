from django.contrib import admin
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

# Optional central router if you want all viewsets registered in one place,
# or include per-app routers (`api/v1/catalog/`, `api/v1/orders/`, etc.).
router = DefaultRouter()

api_v1_patterns = [
    # Authentication (SimpleJWT)
    path("auth/token/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("auth/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("auth/token/verify/", TokenVerifyView.as_view(), name="token_verify"),

    # Feature app routes (each app's urls.py exposes urlpatterns using DefaultRouter / APIViews)
    path("organizations/", include("organizations.urls")),
    path("accounts/", include("accounts.urls")),
    path("catalog/", include("catalog.urls")),
    path("inventory/", include("inventory.urls")),
    path("orders/", include("orders.urls")),
    path("reporting/", include("reporting.urls")),

    # Central router fallback if registering viewsets directly in config/urls.py
    path("", include(router.urls)),
]

urlpatterns = [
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