
from django.contrib import admin
from django.urls import path,include

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('organizations.urls')),
    path('api/', include('catalog.urls')),
    path('api/', include('inventory.urls')),
    path('api/', include('orders.urls')),
    path('api/', include('accounts.urls')),
    path('api/', include('reporting.urls')),
]
