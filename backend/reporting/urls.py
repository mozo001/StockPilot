from django.urls import path
from .views import (
    InventoryValuationView,
    LowStockReportView,
    SalesOrderTotalsView,
    PurchaseOrderTotalsView,
)

urlpatterns = [
    path("reports/inventory-valuation/", InventoryValuationView.as_view()),
    path("reports/low-stock/", LowStockReportView.as_view()),
    path("reports/sales-orders/", SalesOrderTotalsView.as_view()),
    path("reports/purchase-orders/", PurchaseOrderTotalsView.as_view()),
]   