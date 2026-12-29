from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import TYPE_CHECKING
from uuid import UUID

from django.db import connection, transaction

if TYPE_CHECKING:
    from modules.identity.models import User
    from modules.tenants.models import Institute, InstituteMembership

_request_id_var: ContextVar[str] = ContextVar("request_id", default="")
_active_institute_id_var: ContextVar[str] = ContextVar("active_institute_id", default="")
_actor_user_id_var: ContextVar[str] = ContextVar("actor_user_id", default="")


def set_request_id(request_id: str) -> None:
    _request_id_var.set(request_id)


def get_request_id() -> str:
    return _request_id_var.get()


def set_log_actor(user_id: UUID | str | None, institute_id: UUID | str | None = None) -> None:
    _actor_user_id_var.set(str(user_id) if user_id else "")
    _active_institute_id_var.set(str(institute_id) if institute_id else "")


def get_log_context() -> dict[str, str]:
    return {
        "request_id": _request_id_var.get(),
        "actor_user_id": _actor_user_id_var.get(),
        "institute_id": _active_institute_id_var.get(),
    }


def reset_rls_session_vars() -> None:
    """Explicitly clear PostgreSQL session-level RLS GUCs to prevent pool leakage."""
    if connection.connection is None:
        return
    with connection.cursor() as cursor:
        cursor.execute("SELECT set_config('app.current_institute_id', '', false)")
        cursor.execute("SELECT set_config('app.platform_bypass', 'off', false)")


@contextmanager
def rls_tenant_context(institute_id: UUID | str) -> Iterator[None]:
    """Bind transaction-local PostgreSQL RLS tenant context (`SET LOCAL`).

    Fail-closed: outside this block (including inside nested savepoints),
    `app.current_institute_id` is restored to its prior value (default empty),
    causing PostgreSQL RLS policies to return 0 rows and reject writes for `edtech_app`.
    """
    inst_str = str(UUID(str(institute_id)))
    prev_inst_var = _active_institute_id_var.get()
    _active_institute_id_var.set(inst_str)
    prev_pg_inst = ""
    prev_pg_bypass = "off"
    try:
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT COALESCE(current_setting('app.current_institute_id', true), ''), "
                    "COALESCE(current_setting('app.platform_bypass', true), 'off')"
                )
                row = cursor.fetchone()
                if row:
                    prev_pg_inst, prev_pg_bypass = str(row[0]), str(row[1])
                cursor.execute("SELECT set_config('app.platform_bypass', 'off', true)")
                cursor.execute("SELECT set_config('app.current_institute_id', %s, true)", [inst_str])
            try:
                yield
            finally:
                if not connection.needs_rollback:
                    with connection.cursor() as cursor:
                        cursor.execute("SELECT set_config('app.current_institute_id', %s, true)", [prev_pg_inst])
                        cursor.execute("SELECT set_config('app.platform_bypass', %s, true)", [prev_pg_bypass])
    finally:
        _active_institute_id_var.set(prev_inst_var)


@contextmanager
def rls_platform_context() -> Iterator[None]:
    """Transaction-local controlled platform control-plane RLS scope.

    Used strictly by login/membership resolution and platform provisioning/support-grant services
    — NEVER exposed to arbitrary tenant endpoints.
    """
    prev_pg_inst = ""
    prev_pg_bypass = "off"
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT COALESCE(current_setting('app.current_institute_id', true), ''), "
                "COALESCE(current_setting('app.platform_bypass', true), 'off')"
            )
            row = cursor.fetchone()
            if row:
                prev_pg_inst, prev_pg_bypass = str(row[0]), str(row[1])
            cursor.execute("SELECT set_config('app.current_institute_id', '', true)")
            cursor.execute("SELECT set_config('app.platform_bypass', 'on', true)")
        try:
            yield
        finally:
            if not connection.needs_rollback:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT set_config('app.current_institute_id', %s, true)", [prev_pg_inst])
                    cursor.execute("SELECT set_config('app.platform_bypass', %s, true)", [prev_pg_bypass])


@dataclass(frozen=True)
class RequestContext:
    user: User
    request_id: str
    ip_address: str | None = None
    institute: Institute | None = None
    membership: InstituteMembership | None = None
    permissions: frozenset[str] = field(default_factory=frozenset)
    all_branches_access: bool = False
    allowed_branch_ids: frozenset[UUID] = field(default_factory=frozenset)
    support_grant_id: UUID | None = None

    @property
    def institute_id(self) -> UUID | None:
        return self.institute.id if self.institute else None

    def has_permission(self, codename: str) -> bool:
        return codename in self.permissions

    def can_access_branch(self, branch_id: UUID) -> bool:
        if self.all_branches_access:
            return True
        return branch_id in self.allowed_branch_ids
