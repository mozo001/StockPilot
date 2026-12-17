from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView


class InventoryValuationView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Reporting"],
        responses={
            200: inline_serializer(
                name="InventoryValuationReport",
                fields={
                    "total_value": serializers.DecimalField(
                        max_digits=14, decimal_places=2
                    ),
                    "total_items": serializers.IntegerField(),
                },
            )
        },
    )
    def get(self, request):
        # Replace with your actual queryset/aggregation logic
        return Response({"total_value": "0.00", "total_items": 0}, status=status.HTTP_200_OK)


class LowStockReportView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Reporting"],
        responses={
            200: inline_serializer(
                name="LowStockReport",
                fields={
                    "count": serializers.IntegerField(),
                    "items": serializers.ListField(child=serializers.DictField()),
                },
            )
        },
    )
    def get(self, request):
        return Response({"count": 0, "items": []}, status=status.HTTP_200_OK)


class PurchaseOrderTotalsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Reporting"],
        responses={
            200: inline_serializer(
                name="PurchaseOrderTotalsReport",
                fields={
                    "total_orders": serializers.IntegerField(),
                    "total_amount": serializers.DecimalField(
                        max_digits=14, decimal_places=2
                    ),
                },
            )
        },
    )
    def get(self, request):
        return Response({"total_orders": 0, "total_amount": "0.00"}, status=status.HTTP_200_OK)


class SalesOrderTotalsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Reporting"],
        responses={
            200: inline_serializer(
                name="SalesOrderTotalsReport",
                fields={
                    "total_orders": serializers.IntegerField(),
                    "total_amount": serializers.DecimalField(
                        max_digits=14, decimal_places=2
                    ),
                },
            )
        },
    )
    def get(self, request):
        return Response({"total_orders": 0, "total_amount": "0.00"}, status=status.HTTP_200_OK)