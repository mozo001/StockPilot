from drf_spectacular.utils import extend_schema, extend_schema_view


def tagged_viewset_schema(tag: str, **extra_actions):
    """Apply a consistent OpenAPI tag across CRUD actions plus any custom actions."""
    base_actions = {
        action: extend_schema(tags=[tag])
        for action in (
            "list",
            "create",
            "retrieve",
            "update",
            "partial_update",
            "destroy",
        )
    }
    base_actions.update(extra_actions)
    return extend_schema_view(**base_actions)