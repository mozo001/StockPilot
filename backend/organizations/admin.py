from django.contrib import admin
from .models import Organization


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "status", "plan_tier", "created_at"]
    list_filter = ["status", "plan_tier"]
    search_fields = ["name", "slug"]
    readonly_fields = ["slug", "created_at", "updated_at"]   