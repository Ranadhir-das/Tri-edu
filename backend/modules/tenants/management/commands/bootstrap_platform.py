from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError

from modules.identity.models import User
from modules.tenants.services import ensure_default_saas_plans, ensure_permission_catalog


class Command(BaseCommand):
    help = "Bootstrap production permission catalog, default SaaS plans, and optional Platform Super Admin."

    def add_arguments(self, parser) -> None:
        parser.add_argument("--email", type=str, default="", help="Optional Platform Super Admin email.")
        parser.add_argument("--full-name", type=str, default="Platform Super Admin", help="Super Admin full name.")
        parser.add_argument("--password", type=str, default="", help="Super Admin password (min 12 chars).")

    def handle(self, *args, **options) -> None:
        ensure_permission_catalog()
        plans = ensure_default_saas_plans()
        self.stdout.write(
            self.style.SUCCESS(f"Bootstrapped permission catalog and {len(plans)} default SaaS plan(s).")
        )

        email = str(options["email"]).strip().lower()
        password = str(options["password"]).strip()
        full_name = str(options["full_name"]).strip() or "Platform Super Admin"
        if not email:
            return
        if len(password) < 12:
            raise CommandError("Production superadmin password must be at least 12 characters.")

        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "full_name": full_name,
                "is_platform_superadmin": True,
                "is_staff": True,
                "is_email_verified": True,
                "is_active": True,
            },
        )
        user.full_name = full_name
        user.is_platform_superadmin = True
        user.is_staff = True
        user.is_email_verified = True
        user.is_active = True
        user.set_password(password)
        user.save()
        action = "Created" if created else "Updated"
        self.stdout.write(self.style.SUCCESS(f"{action} Platform Super Admin: {user.email}"))
