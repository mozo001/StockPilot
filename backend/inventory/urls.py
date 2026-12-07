from rest_framework.routers import DefaultRouter
from .views import StockMovementViewSet, LowStockAlertViewSet

router = DefaultRouter()
router.register(r"stock-movements", StockMovementViewSet, basename="stock-movement")
router.register(r"low-stock-alerts", LowStockAlertViewSet, basename="low-stock-alert")

urlpatterns = router.urls   