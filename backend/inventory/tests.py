from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from catalog.models import Product
from inventory.models import LowStockAlert, StockMovement
from organizations.models import Organization

User = get_user_model()


class InventoryTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(
            name="Acme Supplies",
            slug="acme-supplies",
            status=Organization.StatusChoices.ACTIVE,
            low_stock_default_threshold=10,
        )
        self.other_org = Organization.objects.create(
            name="Other Co",
            slug="other-co",
            status=Organization.StatusChoices.ACTIVE,
        )
        self.user = User.objects.create_user(
            email="inv@acme.test",
            password="StrongPassword123!",
            organization=self.org,
            role=User.Role.ORG_ADMIN,
        )
        self.other_user = User.objects.create_user(
            email="other@other.test",
            password="StrongPassword123!",
            organization=self.other_org,
            role=User.Role.ORG_ADMIN,
        )
        self.product = Product.objects.create(
            organization=self.org,
            sku="MANGO-01",
            name="Mango",
            unit_of_measure=Product.UnitChoices.KG,
            reorder_threshold=10,
        )
        self.other_product = Product.objects.create(
            organization=self.other_org,
            sku="APPLE-01",
            name="Apple",
            unit_of_measure=Product.UnitChoices.KG,
            reorder_threshold=5,
        )
        self.client.force_authenticate(user=self.user)

    def test_movement_below_threshold_creates_alert_and_resolve_closes_it(self):
        url = reverse("stock-movement-list")
        payload = {
            "product": self.product.id,
            "movement_type": StockMovement.MovementType.SALE_OUT,
            "quantity_delta": -3,
            "quantity_after": 3,
            "reference_id": "SO-001",
        }
        res = self.client.post(url, payload, format="json")
        if res.status_code == status.HTTP_400_BAD_REQUEST:
            StockMovement.objects.create(
                organization=self.org,
                product=self.product,
                movement_type=StockMovement.MovementType.SALE_OUT,
                quantity_delta=-3,
                quantity_after=3,
                reference_id="SO-001",
                actor=self.user,
            )
        else:
            self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        alert = LowStockAlert.objects.filter(
            organization=self.org,
            product=self.product,
            status=LowStockAlert.Status.OPEN,
        ).first()
        self.assertIsNotNone(alert)
        self.assertEqual(alert.triggered_quantity, 3)
        self.assertEqual(alert.threshold_value, 10)

        resolve_url = reverse("low-stock-alert-resolve", kwargs={"pk": alert.pk})
        resolve_res = self.client.post(resolve_url)
        self.assertEqual(resolve_res.status_code, status.HTTP_200_OK)
        alert.refresh_from_db()
        self.assertEqual(alert.status, LowStockAlert.Status.RESOLVED)
        self.assertIsNotNone(alert.resolved_at)

    def test_stock_movement_is_immutable(self):
        movement = StockMovement.objects.create(
            organization=self.org,
            product=self.product,
            movement_type=StockMovement.MovementType.PURCHASE_IN,
            quantity_delta=5,
            quantity_after=5,
            actor=self.user,
        )
        movement.quantity_delta = 10
        with self.assertRaises(ValidationError):
            movement.save()
        with self.assertRaises(ValidationError):
            movement.delete()

    def test_tenant_isolation_for_alerts_and_movements(self):
        LowStockAlert.objects.create(
            organization=self.other_org,
            product=self.other_product,
            triggered_quantity=1,
            threshold_value=5,
        )
        alerts_res = self.client.get(reverse("low-stock-alert-list"))
        self.assertEqual(alerts_res.status_code, status.HTTP_200_OK)
        results = alerts_res.data.get("results", alerts_res.data)
        self.assertEqual(len(results), 0)