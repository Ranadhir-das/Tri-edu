from django.urls import path

from modules.billing.views import (
    AgreementListCreateView,
    ConcessionListCreateView,
    ConcessionReviewView,
    FeePlanListCreateView,
    FinanceOverviewView,
    GuardianWardFeesView,
    PaymentListCreateView,
    PaymentReverseView,
    ReceiptDetailView,
    StudentLedgerView,
    StudentMyFeesView,
)

urlpatterns = [
    path("overview", FinanceOverviewView.as_view(), name="billing-overview"),
    path("plans", FeePlanListCreateView.as_view(), name="billing-plans"),
    path("agreements", AgreementListCreateView.as_view(), name="billing-agreements"),
    path(
        "students/<uuid:student_profile_id>/ledger",
        StudentLedgerView.as_view(),
        name="billing-student-ledger",
    ),
    path("concessions", ConcessionListCreateView.as_view(), name="billing-concessions"),
    path(
        "concessions/<uuid:concession_id>/review",
        ConcessionReviewView.as_view(),
        name="billing-concession-review",
    ),
    path("payments", PaymentListCreateView.as_view(), name="billing-payments"),
    path(
        "payments/<uuid:payment_id>/reverse",
        PaymentReverseView.as_view(),
        name="billing-payment-reverse",
    ),
    path("receipts/<uuid:receipt_id>", ReceiptDetailView.as_view(), name="billing-receipt-detail"),
    path("my", StudentMyFeesView.as_view(), name="billing-student-my"),
    path(
        "wards/<uuid:student_membership_id>",
        GuardianWardFeesView.as_view(),
        name="billing-guardian-ward",
    ),
]
