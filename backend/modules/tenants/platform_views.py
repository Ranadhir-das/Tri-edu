from __future__ import annotations

from django.db.models import Q
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.audit.models import AuditEvent
from modules.audit.serializers import AuditEventSerializer
from modules.common.context import get_request_id, rls_platform_context, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.tenants.models import Branch, Institute, InstituteMembership, SaaSPlan, SupportGrant
from modules.tenants.policies import require_platform_superadmin
from modules.tenants.selectors import get_active_subscription
from modules.tenants.serializers import (
    BranchSerializer,
    InstituteSerializer,
    InvitationRecordSerializer,
    InviteOwnerSerializer,
    PlatformCreateInstituteSerializer,
    PlatformSubscriptionUpdateSerializer,
    ReasonSerializer,
    SaaSPlanSerializer,
    SupportGrantCreateSerializer,
    SupportGrantSerializer,
    TenantSubscriptionSerializer,
)
from modules.tenants.services import (
    create_institute_with_bootstrap,
    create_support_grant,
    ensure_default_saas_plans,
    invite_institute_owner,
    revoke_support_grant,
    set_institute_status,
    update_institute_subscription,
)


class PlatformOverviewView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Platform"], operation_id="platform_overview_get", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        require_platform_superadmin(request)
        now = timezone.now()
        with rls_platform_context():
            total_institutes = Institute.objects.count()
            active_institutes = Institute.objects.filter(status=Institute.Status.ACTIVE).count()
            suspended_institutes = Institute.objects.filter(status=Institute.Status.SUSPENDED).count()
            total_branches = Branch.objects.count()
            active_plans = SaaSPlan.objects.filter(is_active=True).count()
            active_support_grants = SupportGrant.objects.filter(
                revoked_at__isnull=True, starts_at__lte=now, expires_at__gt=now
            ).count()
        return Response(
            {
                "data": {
                    "total_institutes": total_institutes,
                    "active_institutes": active_institutes,
                    "suspended_institutes": suspended_institutes,
                    "total_branches": total_branches,
                    "active_plans": active_plans,
                    "active_support_grants": active_support_grants,
                },
                "meta": {"request_id": get_request_id()},
            }
        )


class PlatformPlanListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Platform"], operation_id="platform_plans_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        require_platform_superadmin(request)
        ensure_default_saas_plans()
        plans = SaaSPlan.objects.all().order_by("default_max_students", "name")
        return Response(
            {"data": SaaSPlanSerializer(plans, many=True).data, "meta": {"request_id": get_request_id()}}
        )

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_plans_create",
        request=SaaSPlanSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        require_platform_superadmin(request)
        serializer = SaaSPlanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        plan = serializer.save()
        return Response(
            {"data": SaaSPlanSerializer(plan).data, "meta": {"request_id": get_request_id()}},
            status=status.HTTP_201_CREATED,
        )


class PlatformPlanDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_plan_update",
        request=SaaSPlanSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request, plan_id: str) -> Response:
        require_platform_superadmin(request)
        plan = SaaSPlan.objects.filter(id=plan_id).first()
        if plan is None:
            raise DomainError("SaaS plan not found.", code="resource_not_found", status_code=404)
        serializer = SaaSPlanSerializer(plan, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        plan = serializer.save()
        return Response(
            {"data": SaaSPlanSerializer(plan).data, "meta": {"request_id": get_request_id()}}
        )


class PlatformInstituteListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Platform"], operation_id="platform_institutes_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        require_platform_superadmin(request)
        qs = Institute.objects.all().order_by("-created_at")
        search = request.query_params.get("search", "").strip()
        status_filter = request.query_params.get("status", "").strip()
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(slug__icontains=search))
        if status_filter:
            qs = qs.filter(status=status_filter)

        paginator = StandardPageNumberPagination()
        page = paginator.paginate_queryset(qs, request)
        items = []
        with rls_platform_context():
            for inst in page or []:
                sub = get_active_subscription(inst.id)
                branch_count = Branch.objects.filter(institute=inst).count()
                member_count = InstituteMembership.objects.filter(
                    institute=inst, status=InstituteMembership.Status.ACTIVE
                ).count()
                row = InstituteSerializer(inst).data
                row["branch_count"] = branch_count
                row["active_member_count"] = member_count
                row["subscription"] = TenantSubscriptionSerializer(sub).data if sub else None
                items.append(row)
        return paginator.get_paginated_response(items)

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_institutes_create",
        request=PlatformCreateInstituteSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = require_platform_superadmin(request)
        serializer = PlatformCreateInstituteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        result = create_institute_with_bootstrap(
            ctx=ctx,
            name=d["name"],
            slug=d["slug"],
            legal_name=d.get("legal_name", ""),
            timezone_name=d.get("timezone", "Asia/Kolkata"),
            currency=d.get("currency", "INR"),
            contact_email=d.get("contact_email", ""),
            contact_phone=d.get("contact_phone", ""),
            plan_id=d.get("plan_id"),
            max_branches=d.get("max_branches"),
            max_students=d.get("max_students"),
            max_staff=d.get("max_staff"),
            initial_branch_name=d.get("initial_branch_name", "Main Branch"),
            initial_branch_code=d.get("initial_branch_code", "MAIN"),
            initial_branch_city=d.get("initial_branch_city", ""),
            owner_email=d.get("owner_email"),
            owner_full_name=d.get("owner_full_name", ""),
        )
        data = {
            "institute": InstituteSerializer(result["institute"]).data,
            "subscription": TenantSubscriptionSerializer(result["subscription"]).data,
            "initial_branch": BranchSerializer(result["initial_branch"]).data,
            "owner_invitation": (
                InvitationRecordSerializer(result["owner_invitation"]).data
                if result["owner_invitation"]
                else None
            ),
            # Returned once on creation so platform admin can deliver secure onboarding link
            "owner_invite_link_token": result["owner_invitation_token"],
        }
        return Response(
            {"data": data, "meta": {"request_id": get_request_id()}},
            status=status.HTTP_201_CREATED,
        )


class PlatformInstituteDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Platform"], operation_id="platform_institute_detail", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, institute_id: str) -> Response:
        require_platform_superadmin(request)
        inst = Institute.objects.filter(id=institute_id).first()
        if inst is None:
            raise DomainError("Institute not found.", code="resource_not_found", status_code=404)
        with rls_tenant_context(inst.id):
            branches = list(Branch.objects.filter(institute=inst).order_by("name"))
            sub = get_active_subscription(inst.id)
            active_members = InstituteMembership.objects.filter(
                institute=inst, status=InstituteMembership.Status.ACTIVE
            ).count()
        return Response(
            {
                "data": {
                    "institute": InstituteSerializer(inst).data,
                    "subscription": TenantSubscriptionSerializer(sub).data if sub else None,
                    "branches": BranchSerializer(branches, many=True).data,
                    "active_member_count": active_members,
                },
                "meta": {"request_id": get_request_id()},
            }
        )

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_institute_subscription_update",
        request=PlatformSubscriptionUpdateSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request, institute_id: str) -> Response:
        ctx = require_platform_superadmin(request)
        inst = Institute.objects.filter(id=institute_id).first()
        if inst is None:
            raise DomainError("Institute not found.", code="resource_not_found", status_code=404)
        serializer = PlatformSubscriptionUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        sub = update_institute_subscription(
            ctx=ctx,
            institute=inst,
            **serializer.validated_data,
        )
        return Response(
            {
                "data": TenantSubscriptionSerializer(sub).data,
                "meta": {"request_id": get_request_id()},
            }
        )


class PlatformInstituteActivateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_institute_activate",
        request=ReasonSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, institute_id: str) -> Response:
        ctx = require_platform_superadmin(request)
        inst = Institute.objects.filter(id=institute_id).first()
        if inst is None:
            raise DomainError("Institute not found.", code="resource_not_found", status_code=404)
        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = set_institute_status(
            ctx=ctx,
            institute=inst,
            new_status=Institute.Status.ACTIVE,
            reason=serializer.validated_data.get("reason", ""),
        )
        return Response(
            {"data": InstituteSerializer(updated).data, "meta": {"request_id": get_request_id()}}
        )


class PlatformInstituteSuspendView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_institute_suspend",
        request=ReasonSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, institute_id: str) -> Response:
        ctx = require_platform_superadmin(request)
        inst = Institute.objects.filter(id=institute_id).first()
        if inst is None:
            raise DomainError("Institute not found.", code="resource_not_found", status_code=404)
        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = set_institute_status(
            ctx=ctx,
            institute=inst,
            new_status=Institute.Status.SUSPENDED,
            reason=serializer.validated_data.get("reason", ""),
        )
        return Response(
            {"data": InstituteSerializer(updated).data, "meta": {"request_id": get_request_id()}}
        )


class PlatformInviteOwnerView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_institute_invite_owner",
        request=InviteOwnerSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, institute_id: str) -> Response:
        ctx = require_platform_superadmin(request)
        inst = Institute.objects.filter(id=institute_id).first()
        if inst is None:
            raise DomainError("Institute not found.", code="resource_not_found", status_code=404)
        serializer = InviteOwnerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invite, raw_token = invite_institute_owner(
            ctx=ctx,
            institute=inst,
            email=serializer.validated_data["email"],
            full_name=serializer.validated_data.get("full_name", ""),
        )
        return Response(
            {
                "data": {
                    "invitation": InvitationRecordSerializer(invite).data,
                    "invite_token": raw_token,
                },
                "meta": {"request_id": get_request_id()},
            },
            status=status.HTTP_201_CREATED,
        )


class PlatformSupportGrantListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_support_grants_list",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request: Request) -> Response:
        require_platform_superadmin(request)
        with rls_platform_context():
            grants = list(
                SupportGrant.objects.select_related("institute", "support_user", "approved_by")
                .order_by("-created_at")[:100]
            )
        return Response(
            {
                "data": SupportGrantSerializer(grants, many=True).data,
                "meta": {"request_id": get_request_id()},
            }
        )

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_support_grants_create",
        request=SupportGrantCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = require_platform_superadmin(request)
        serializer = SupportGrantCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        inst = Institute.objects.filter(id=d["institute_id"]).first()
        if inst is None:
            raise DomainError("Institute not found.", code="resource_not_found", status_code=404)
        grant = create_support_grant(
            ctx=ctx,
            institute=inst,
            support_user_id=d.get("support_user_id") or ctx.user.id,
            reason=d["reason"],
            ticket_reference=d["ticket_reference"],
            duration_minutes=d["duration_minutes"],
        )
        return Response(
            {"data": SupportGrantSerializer(grant).data, "meta": {"request_id": get_request_id()}},
            status=status.HTTP_201_CREATED,
        )


class PlatformSupportGrantRevokeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_support_grant_revoke",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, grant_id: str) -> Response:
        ctx = require_platform_superadmin(request)
        with rls_platform_context():
            grant = SupportGrant.objects.filter(id=grant_id).first()
            if grant is None:
                raise DomainError("Support grant not found.", code="resource_not_found", status_code=404)
            inst_id = grant.institute_id
        revoked = revoke_support_grant(ctx=ctx, grant_id=grant.id, institute_id=inst_id)
        return Response(
            {"data": SupportGrantSerializer(revoked).data, "meta": {"request_id": get_request_id()}}
        )


class PlatformAuditLogView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Platform"],
        operation_id="platform_audit_events_list",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request: Request) -> Response:
        require_platform_superadmin(request)
        qs = AuditEvent.objects.filter(scope=AuditEvent.Scope.PLATFORM).order_by("-created_at")
        action_filter = request.query_params.get("action", "").strip()
        if action_filter:
            qs = qs.filter(action__icontains=action_filter)
        paginator = StandardPageNumberPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(AuditEventSerializer(page, many=True).data)
