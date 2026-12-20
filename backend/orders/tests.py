from decimal import Decimal
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from catalog.models import Product, Supplier
from orders.models import PurchaseOrder, SalesOrder
from organizations.models import Organization

User = get_user_model()


class OrderWorkflowTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(
            name="Acme Supplies",
            slug="acme-supplies-orders",
            status=Organization.StatusChoices.ACTIVE,
        )
        self.user = User.objects.create_user(
            email="orders@acme.test",
            password="StrongPassword123!",
            organization=self.org,
            role=User.Role.ORG_ADMIN,
        )
        self.supplier = Supplier.objects.create(
            organization=self.org,
            name="Fresh Farms",
            email="farms@example.com",
        )
        self.product = Product.objects.create(
            organization=self.org,
            sku="MANGO-02",
            name="Mango",
            unit_of_measure=Product.UnitChoices.KG,
            cost_price=Decimal("10.00"),
            selling_price=Decimal("15.00"),
            reorder_threshold=5,
        )
        self.client.force_authenticate(user=self.user)

    def test_purchase_order_create_approve_receive(self):
        create_url = reverse("purchase-order-list")
        create_res = self.client.post(
            create_url,
            {
                "supplier": self.supplier.id,
                "notes": "Weekly fruit restock",
                "items": [
                    {
                        "product": self.product.id,
                        "quantity_ordered": 10,
                        "unit_cost": "10.00",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        po_id = create_res.data["id"]
        po = PurchaseOrder.objects.get(pk=po_id)
        self.assertEqual(po.status, PurchaseOrder.Status.DRAFT)

        approve_res = self.client.post(
            reverse("purchase-order-approve", kwargs={"pk": po_id})
        )
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
        self.assertEqual(approve_res.data["status"], PurchaseOrder.Status.APPROVED)

        item_id = po.items.first().id
        receive_res = self.client.post(
            reverse("purchase-order-receive", kwargs={"pk": po_id}),
            {"items": [{"purchase_order_item_id": item_id, "quantity": 10}]},
            format="json",
        )
        self.assertEqual(receive_res.status_code, status.HTTP_200_OK)
        self.assertEqual(receive_res.data["status"], PurchaseOrder.Status.RECEIVED)

    def test_sales_order_create_confirm_fulfill(self):
        create_url = reverse("sales-order-list")
        create_res = self.client.post(
            create_url,
            {
                "customer_name": "Retail Buyer",
                "customer_email": "buyer@example.com",
                "items": [
                    {
                        "product": self.product.id,
                        "quantity_ordered": 4,
                        "unit_price": "15.00",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        so_id = create_res.data["id"]
        self.assertEqual(
            SalesOrder.objects.get(pk=so_id).status, SalesOrder.Status.DRAFT
        )

        confirm_res = self.client.post(
            reverse("sales-order-confirm", kwargs={"pk": so_id})
        )
        self.assertEqual(confirm_res.status_code, status.HTTP_200_OK)
        self.assertEqual(confirm_res.data["status"], SalesOrder.Status.CONFIRMED)

        fulfill_res = self.client.post(
            reverse("sales-order-fulfill", kwargs={"pk": so_id})
        )
        self.assertEqual(fulfill_res.status_code, status.HTTP_200_OK)
        self.assertEqual(fulfill_res.data["status"], SalesOrder.Status.FULFILLED)