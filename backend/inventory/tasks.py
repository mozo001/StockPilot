try:
    from celery import shared_task  # type: ignore[import-not-found]
except ImportError:
    def shared_task(*args, **kwargs):
        if args and callable(args[0]) and not kwargs:
            return args[0]
        def _decorator(func):
            return func
        return _decorator