from django.db.models.signals import post_save
from django.dispatch import receiver
from .models import StockMovement, LowStockAlert


@receiver(post_save, sender=StockMovement)
def on_stock_movement_created(sender, instance, created, **kwargs):
    if not created:
        return
    if instance.quantity_after < instance.product.reorder_threshold:
        already_open = LowStockAlert.objects.filter(
            product=instance.product,
            status=LowStockAlert.Status.OPEN,
        ).exists()
        if not already_open:
            LowStockAlert.objects.create(
                organization=instance.organization,
                product=instance.product,
                triggered_quantity=instance.quantity_after,
                threshold_value=instance.product.reorder_threshold,
            )   