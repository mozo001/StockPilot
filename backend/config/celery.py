import os

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

try:
    from celery import Celery as CeleryApp
except ImportError:
    CeleryApp = None

if CeleryApp is not None:
    app = CeleryApp("StockPilot")
    app.config_from_object("django.conf:settings", namespace="CELERY")
    app.autodiscover_tasks()
else:
    app = None