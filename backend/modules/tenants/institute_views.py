from __future__ import annotations

from uuid import UUID

from django.db.models import Q
from django.http import HttpResponse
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
from modules.audit.services import record_audit_event
from modules.common.context import get_request_id, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.identity.models import AccountInvitation
from modules.tenants.models import Branch, InstituteMembership, Role, TenantSetting
from modules.tenants.policies import require_branch_access, require_permission, resolve_tenant_context
from modules.tenants.selectors import (
    get_active_subscription,
    list_delegatable_permissions,
    list_scoped_branches,
    list_scoped_invitations,
    list_scoped_memberships,
    list_scoped_roles,
    list_scoped_tenant_audit,
    list_verified_wards_for_guardian,
)
from modules.tenants.serializers import (
    BranchCreateSerializer,
    BranchSerializer,
    BranchUpdateSerializer,
    CustomRoleCreateSerializer,
    CustomRoleUpdateSerializer,
    GuardianWardSerializer,
    InstituteSerializer,
    InvitationRecordSerializer,
    InviteStaffSerializer,
    MembershipListSerializer,
    MembershipUpdateSerializer,
    PermissionSerializer,
    RoleSerializer,
    TenantSettingSerializer,
    TenantSubscriptionSerializer,
)
from modules.tenants.services import (
    create_branch,
    create_custom_role,
    invite_staff_member,
    update_branch,
    update_custom_role,
    update_membership,
)


class CurrentInstituteDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_current_get", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request, allow_support_read_only=True)
        assert ctx.institute is not None
        require_permission(ctx, "tenancy.institute.read")

        with rls_tenant_context(ctx.institute.id):
            sub = get_active_subscription(ctx.institute.id)
            setting, _ = TenantSetting.objects.get_or_create(institute=ctx.institute)
            branch_count = list_scoped_branches(ctx).filter(status=Branch.Status.ACTIVE).count()
            active_member_count = (
                list_scoped_memberships(ctx)
                .filter(status=InstituteMembership.Status.ACTIVE)
                .count()
                if ctx.has_permission("tenancy.membership.read")
                else None
            )
            pending_invites = (
                list_scoped_invitations(ctx)
                .filter(status=AccountInvitation.Status.PENDING)
                .count()
                if ctx.has_permission("tenancy.membership.read")
                else None
            )

        if ctx.support_grant_id:
            record_audit_event(
                scope=AuditEvent.Scope.TENANT,
                institute_id=ctx.institute.id,
                support_grant_id=ctx.support_grant_id,
                action="tenancy.support.institute_viewed",
                actor_user_id=ctx.user.id,
                actor_email=ctx.user.email,
                ip_address=ctx.ip_address,
            )

        return Response(
            {
                "data": {
                    "institute": InstituteSerializer(ctx.institute).data,
                    "settings": TenantSettingSerializer(setting).data,
                    "subscription": TenantSubscriptionSerializer(sub).data if sub else None,
                    "counts": {
                        "active_branches": branch_count,
                        "active_members": active_member_count,
                        "pending_invitations": pending_invites,
                    },
                },
                "meta": {"request_id": get_request_id()},
            }
        )

    @extend_schema(
        tags=["Institute"],
        operation_id="institute_current_update",
        request=InstituteSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        require_permission(ctx, "tenancy.institute.manage")

        serializer = InstituteSerializer(ctx.institute, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        inst = serializer.save()

        settings_payload = request.data.get("settings") if isinstance(request.data, dict) else None
        with rls_tenant_context(inst.id):
            setting, _ = TenantSetting.objects.get_or_create(institute=inst)
            if isinstance(settings_payload, dict):
                s_ser = TenantSettingSerializer(setting, data=settings_payload, partial=True)
                s_ser.is_valid(raise_exception=True)
                setting = s_ser.save()

        record_audit_event(
            scope=AuditEvent.Scope.TENANT,
            institute_id=inst.id,
            action="tenancy.institute.updated",
            actor_user_id=ctx.user.id,
            actor_email=ctx.user.email,
            target_type="Institute",
            target_id=inst.id,
            ip_address=ctx.ip_address,
        )
        return Response(
            {
                "data": {
                    "institute": InstituteSerializer(inst).data,
                    "settings": TenantSettingSerializer(setting).data,
                },
                "meta": {"request_id": get_request_id()},
            }
        )


class InstituteBranchListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_branches_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request, allow_support_read_only=True)
        assert ctx.institute is not None
        require_permission(ctx, "tenancy.branch.read")
        with rls_tenant_context(ctx.institute.id):
            qs = list_scoped_branches(ctx)
            search = request.query_params.get("search", "").strip()
            status_f = request.query_params.get("status", "").strip()
            if search:
                qs = qs.filter(Q(name__icontains=search) | Q(code__icontains=search) | Q(city__icontains=search))
            if status_f:
                qs = qs.filter(status=status_f)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(BranchSerializer(page, many=True).data)

    @extend_schema(
        tags=["Institute"],
        operation_id="institute_branches_create",
        request=BranchCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        serializer = BranchCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        branch = create_branch(
            ctx=ctx,
            code=d["code"],
            name=d["name"],
            address_line=d.get("address_line", ""),
            city=d.get("city", ""),
            timezone_name=d.get("timezone", "Asia/Kolkata"),
            is_virtual=d.get("is_virtual", False),
        )
        return Response(
            {"data": BranchSerializer(branch).data, "meta": {"request_id": get_request_id()}},
            status=status.HTTP_201_CREATED,
        )


class InstituteBranchDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_branch_detail", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, branch_id: str) -> Response:
        ctx = resolve_tenant_context(request, allow_support_read_only=True)
        assert ctx.institute is not None
        require_permission(ctx, "tenancy.branch.read")
        with rls_tenant_context(ctx.institute.id):
            branch = Branch.objects.filter(id=branch_id, institute=ctx.institute).first()
            if branch is None:
                raise DomainError("Branch not found.", code="resource_not_found", status_code=404)
            require_branch_access(ctx, branch.id)
            return Response(
                {"data": BranchSerializer(branch).data, "meta": {"request_id": get_request_id()}}
            )

    @extend_schema(
        tags=["Institute"],
        operation_id="institute_branch_update",
        request=BranchUpdateSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request, branch_id: str) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        serializer = BranchUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with rls_tenant_context(ctx.institute.id):
            branch = Branch.objects.filter(id=branch_id, institute=ctx.institute).first()
            if branch is None:
                raise DomainError("Branch not found.", code="resource_not_found", status_code=404)
            target_id = branch.id
        updated = update_branch(ctx=ctx, branch_id=target_id, data=serializer.validated_data)
        return Response(
            {"data": BranchSerializer(updated).data, "meta": {"request_id": get_request_id()}}
        )


class InstitutePermissionCatalogView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_permissions_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "tenancy.role.read")
        perms = list_delegatable_permissions(ctx)
        return Response(
            {
                "data": PermissionSerializer(perms, many=True).data,
                "meta": {"request_id": get_request_id()},
            }
        )


class InstituteRoleListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_roles_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request, allow_support_read_only=True)
        assert ctx.institute is not None
        require_permission(ctx, "tenancy.role.read")
        with rls_tenant_context(ctx.institute.id):
            roles = list(list_scoped_roles(ctx))
            return Response(
                {"data": RoleSerializer(roles, many=True).data, "meta": {"request_id": get_request_id()}}
            )

    @extend_schema(
        tags=["Institute"],
        operation_id="institute_roles_create",
        request=CustomRoleCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        serializer = CustomRoleCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        role = create_custom_role(
            ctx=ctx,
            code=d["code"],
            name=d["name"],
            permissions=d["permissions"],
        )
        with rls_tenant_context(ctx.institute.id):  # type: ignore[union-attr]
            role = Role.objects.prefetch_related("grants__permission").get(id=role.id)
            return Response(
                {"data": RoleSerializer(role).data, "meta": {"request_id": get_request_id()}},
                status=status.HTTP_201_CREATED,
            )


class InstituteRoleDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Institute"],
        operation_id="institute_role_update",
        request=CustomRoleUpdateSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request, role_id: str) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        serializer = CustomRoleUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        with rls_tenant_context(ctx.institute.id):
            role = Role.objects.filter(id=role_id, institute=ctx.institute).first()
            if role is None:
                raise DomainError("Role not found.", code="resource_not_found", status_code=404)
            target_id = role.id
        updated = update_custom_role(
            ctx=ctx,
            role_id=target_id,
            name=d.get("name"),
            permissions=d.get("permissions"),
            is_active=d.get("is_active"),
        )
        with rls_tenant_context(ctx.institute.id):
            updated = Role.objects.prefetch_related("grants__permission").get(id=updated.id)
            return Response(
                {"data": RoleSerializer(updated).data, "meta": {"request_id": get_request_id()}}
            )


class InstituteMembershipListView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_memberships_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request, allow_support_read_only=True)
        assert ctx.institute is not None
        require_permission(ctx, "tenancy.membership.read")
        with rls_tenant_context(ctx.institute.id):
            qs = list_scoped_memberships(ctx)
            search = request.query_params.get("search", "").strip()
            status_f = request.query_params.get("status", "").strip()
            role_f = request.query_params.get("role_category", "").strip()
            if search:
                qs = qs.filter(
                    Q(user__full_name__icontains=search)
                    | Q(user__email__icontains=search)
                    | Q(role__name__icontains=search)
                )
            if status_f:
                qs = qs.filter(status=status_f)
            if role_f:
                qs = qs.filter(role__role_category=role_f)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(MembershipListSerializer(page, many=True).data)


class InstituteMembershipDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Institute"],
        operation_id="institute_membership_update",
        request=MembershipUpdateSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request, membership_id: str) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        serializer = MembershipUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        with rls_tenant_context(ctx.institute.id):
            mem = InstituteMembership.objects.filter(id=membership_id, institute=ctx.institute).first()
            if mem is None:
                raise DomainError("Membership not found.", code="resource_not_found", status_code=404)
            target_id = mem.id
        updated = update_membership(
            ctx=ctx,
            membership_id=target_id,
            status_val=d.get("status"),
            role_id=d.get("role_id"),
            all_branches_access=d.get("all_branches_access"),
            branch_ids=d.get("branch_ids"),
        )
        with rls_tenant_context(ctx.institute.id):
            updated = (
                InstituteMembership.objects.select_related("user", "role")
                .prefetch_related("branch_scopes__branch")
                .get(id=updated.id)
            )
            return Response(
                {"data": MembershipListSerializer(updated).data, "meta": {"request_id": get_request_id()}}
            )


class InstituteInvitationListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_invitations_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        require_permission(ctx, "tenancy.membership.read")
        with rls_tenant_context(ctx.institute.id):
            qs = list_scoped_invitations(ctx)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(InvitationRecordSerializer(page, many=True).data)

    @extend_schema(
        tags=["Institute"],
        operation_id="institute_invitations_create",
        request=InviteStaffSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        serializer = InviteStaffSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        invite, raw_token = invite_staff_member(
            ctx=ctx,
            email=d["email"],
            full_name=d["full_name"],
            role_id=d["role_id"],
            all_branches_access=d.get("all_branches_access", False),
            branch_ids=d.get("branch_ids", []),
        )
        with rls_tenant_context(ctx.institute.id):  # type: ignore[union-attr]
            invite_data = InvitationRecordSerializer(invite).data
        return Response(
            {
                "data": {"invitation": invite_data, "invite_token": raw_token},
                "meta": {"request_id": get_request_id()},
            },
            status=status.HTTP_201_CREATED,
        )


class InstituteInvitationRevokeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Institute"],
        operation_id="institute_invitation_revoke",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, invitation_id: str) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        require_permission(ctx, "tenancy.membership.manage")
        with rls_tenant_context(ctx.institute.id):
            invite = AccountInvitation.objects.filter(
                id=invitation_id, institute=ctx.institute, status=AccountInvitation.Status.PENDING
            ).first()
            if invite is None:
                raise DomainError("Pending invitation not found.", code="resource_not_found", status_code=404)
            invite.status = AccountInvitation.Status.REVOKED
            invite.save(update_fields=["status", "updated_at"])
        record_audit_event(
            scope=AuditEvent.Scope.TENANT,
            institute_id=ctx.institute.id,
            action="tenancy.invitation.revoked",
            actor_user_id=ctx.user.id,
            actor_email=ctx.user.email,
            target_type="AccountInvitation",
            target_id=invite.id,
            ip_address=ctx.ip_address,
        )
        return Response(
            {"data": {"revoked": True}, "meta": {"request_id": get_request_id()}}
        )


class InstituteAuditLogView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_audit_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request, allow_support_read_only=True)
        assert ctx.institute is not None
        require_permission(ctx, "audit.tenant.read")
        qs = list_scoped_tenant_audit(ctx)
        action_f = request.query_params.get("action", "").strip()
        if action_f:
            qs = qs.filter(action__icontains=action_f)
        paginator = StandardPageNumberPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(AuditEventSerializer(page, many=True).data)


class InstituteAuditExportView(APIView):
    """Protected tenant-scoped audit CSV export proving authorization enforcement on exports."""

    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="institute_audit_export", responses={200: OpenApiTypes.STR})
    def get(self, request: Request) -> HttpResponse:
        ctx = resolve_tenant_context(request, allow_support_read_only=True)
        assert ctx.institute is not None
        require_permission(ctx, "audit.tenant.read")
        if not ctx.all_branches_access:
            raise DomainError(
                "Full tenant audit export requires institute-wide audit privileges.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        events = list(list_scoped_tenant_audit(ctx)[:500])
        record_audit_event(
            scope=AuditEvent.Scope.TENANT,
            institute_id=ctx.institute.id,
            support_grant_id=ctx.support_grant_id,
            action="audit.export.downloaded",
            actor_user_id=ctx.user.id,
            actor_email=ctx.user.email,
            metadata={"exported_rows": len(events)},
            ip_address=ctx.ip_address,
        )

        from modules.common.csv_utils import render_safe_csv

        csv_body = render_safe_csv(
            ["id", "created_at", "action", "actor_email", "target_type", "target_id", "reason"],
            [
                [ev.id, ev.created_at.isoformat(), ev.action, ev.actor_email, ev.target_type, ev.target_id, ev.reason]
                for ev in events
            ],
        )
        resp = HttpResponse(csv_body, content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = (
            f'attachment; filename="audit-{ctx.institute.slug}-{timezone.now().strftime("%Y%m%d")}.csv"'
        )
        return resp


class GuardianMyWardsView(APIView):
    """Guardian foundation endpoint proving strict verification & ward-scoping controls."""

    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="guardian_wards_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        require_permission(ctx, "guardian.wards.read")
        if ctx.membership is None or ctx.membership.role.role_category != Role.Category.GUARDIAN:
            raise DomainError(
                "Guardian membership context is required.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        with rls_tenant_context(ctx.institute.id):
            wards = list(list_verified_wards_for_guardian(ctx))
            return Response(
                {
                    "data": GuardianWardSerializer(wards, many=True).data,
                    "meta": {"request_id": get_request_id()},
                }
            )


class GuardianWardDetailView(APIView):
    """Object-level guardian check: rejects unrelated or unverified student_membership_id."""

    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Institute"], operation_id="guardian_ward_detail", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, student_membership_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        require_permission(ctx, "guardian.wards.read")
        if ctx.membership is None or ctx.membership.role.role_category != Role.Category.GUARDIAN:
            raise DomainError(
                "Guardian membership context is required.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        with rls_tenant_context(ctx.institute.id):
            link = list_verified_wards_for_guardian(ctx).filter(
                student_membership_id=student_membership_id
            ).first()
            if link is None:
                raise DomainError(
                    "No verified active guardian relationship exists for this student.",
                    code="guardian_unverified",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            return Response(
                {"data": GuardianWardSerializer(link).data, "meta": {"request_id": get_request_id()}}
            )
