from __future__ import annotations

from typing import Any

from celery import Task

from modules.common.context import reset_rls_session_vars, rls_tenant_context


class TenantTask(Task):
    """Base Celery task enforcing explicit tenant_id and PostgreSQL RLS isolation.

    Background tasks never trust ambient state. Every task receives an explicit
    `institute_id` and executes inside a transaction-local `SET LOCAL` RLS scope,
    verifying the institute is ACTIVE before running business logic.
    """

    abstract = True

    def execute_in_tenant(self, institute_id: str, fn: Any, *args: Any, **kwargs: Any) -> Any:
        from modules.tenants.models import Institute

        try:
            with rls_tenant_context(institute_id):
                institute = Institute.objects.filter(id=institute_id).first()
                if institute is None or institute.status != Institute.Status.ACTIVE:
                    raise PermissionError("Institute is not active; refusing background task execution.")
                return fn(institute, *args, **kwargs)
        finally:
            reset_rls_session_vars()
