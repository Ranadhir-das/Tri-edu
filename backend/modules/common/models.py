import uuid

from django.db import models


def generate_uuid7() -> uuid.UUID:
    """Generate time-ordered UUIDv7 (native in Python 3.14 stdlib)."""
    return uuid.uuid7()


class TimestampedModel(models.Model):
    id = models.UUIDField(primary_key=True, default=generate_uuid7, editable=False)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True
