import os

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

try:
    from importlib import import_module

    CeleryApp = getattr(import_module("celery"), "Celery")
except ImportError:
    CeleryApp = None

if CeleryApp is not None:
    app = CeleryApp("StockPilot")
    app.config_from_object("django.conf:settings", namespace="CELERY")
    app.autodiscover_tasks()
else:
    app = None