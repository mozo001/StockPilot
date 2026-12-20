import os

if os.getenv("ENABLE_CELERY") == "1":
    try:
        from .celery import app as celery_app
    except ImportError:
        celery_app = None
else:
    celery_app = None

__all__ = ("celery_app",)
