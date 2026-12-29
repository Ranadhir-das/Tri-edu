from __future__ import annotations

import json

from django.core.management.base import BaseCommand

from modules.identity.retention import (
    RETENTION_POLICY_REGISTRY,
    apply_ephemeral_auth_hygiene,
    inspect_ephemeral_hygiene_candidates,
)


class Command(BaseCommand):
    help = "Inspect DPDP retention posture (dry-run by default) and optionally apply ephemeral auth hygiene."

    def add_arguments(self, parser) -> None:
        parser.add_argument("--older-than-days", type=int, default=90)
        parser.add_argument(
            "--apply-ephemeral-hygiene",
            action="store_true",
            help="Purge ONLY expired/revoked ephemeral auth tokens/sessions older than cutoff.",
        )

    def handle(self, *args, **options) -> None:
        days = int(options["older_than_days"])
        preview = inspect_ephemeral_hygiene_candidates(older_than_days=days)
        result: dict[str, object] = {
            "policy_count": len(RETENTION_POLICY_REGISTRY),
            "preview": preview,
            "applied": False,
        }
        if options["apply_ephemeral_hygiene"]:
            result["applied"] = True
            result["hygiene_result"] = apply_ephemeral_auth_hygiene(older_than_days=days)
        self.stdout.write(json.dumps(result, indent=2))
