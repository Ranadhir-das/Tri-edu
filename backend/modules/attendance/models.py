from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from modules.common.models import TimestampedModel


class TeacherWorkAttendance(TimestampedModel):
    """Separate teacher/staff daily work attendance (zero payroll, GPS, or biometrics)."""

    class Status(models.TextChoices):
        PRESENT = "PRESENT", "Present"
        HALF_DAY = "HALF_DAY", "Half Day"
        ON_LEAVE = "ON_LEAVE", "On Leave"
        ABSENT = "ABSENT", "Absent"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="teacher_work_attendance"
    )
    staff_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="work_attendance_records",
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="staff_work_attendance"
    )
    work_date = models.DateField(db_index=True)
    check_in_at = models.DateTimeField()
    check_out_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PRESENT)
    notes = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "attendance_teacher_work"
        ordering = ["-work_date", "-check_in_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_twa_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "staff_membership", "work_date"],
                name="uq_twa_inst_staff_date",
            ),
            models.CheckConstraint(
                condition=Q(check_out_at__isnull=True) | Q(check_out_at__gte=F("check_in_at")),
                name="chk_twa_checkout_after_checkin",
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "branch", "work_date"], name="idx_twa_inst_br_date"),
        ]

    def __str__(self) -> str:
        return f"StaffWork({self.staff_membership_id} @ {self.work_date}: {self.status})"


class TeacherAttendanceCorrection(TimestampedModel):
    class ReviewStatus(models.TextChoices):
        PENDING = "PENDING", "Pending Review"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="teacher_attendance_corrections"
    )
    work_attendance = models.ForeignKey(
        TeacherWorkAttendance, on_delete=models.PROTECT, related_name="corrections"
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="requested_staff_corrections"
    )
    original_status = models.CharField(max_length=16)
    proposed_status = models.CharField(max_length=16, choices=TeacherWorkAttendance.Status.choices)
    proposed_check_in_at = models.DateTimeField(null=True, blank=True)
    proposed_check_out_at = models.DateTimeField(null=True, blank=True)
    reason = models.CharField(max_length=255)
    review_status = models.CharField(
        max_length=16, choices=ReviewStatus.choices, default=ReviewStatus.PENDING, db_index=True
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reviewed_staff_corrections",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "attendance_teacher_correction"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"StaffCorrection({self.work_attendance_id}: {self.review_status})"


class StudentAttendanceRegister(TimestampedModel):
    """Classroom attendance register bound 1:1 to a concrete ClassSession."""

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        FINALIZED = "FINALIZED", "Finalized"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="attendance_registers"
    )
    session = models.OneToOneField(
        "academics.ClassSession", on_delete=models.PROTECT, related_name="attendance_register"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="attendance_registers"
    )
    responsible_teacher = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="responsible_registers",
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    version = models.PositiveIntegerField(default=1)
    last_sync_op_id = models.CharField(max_length=128, blank=True, default="")
    finalized_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="finalized_registers",
    )
    finalized_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "attendance_student_register"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_att_reg_inst_id"),
            models.UniqueConstraint(fields=["institute", "session"], name="uq_att_reg_inst_sess"),
        ]

    def __str__(self) -> str:
        return f"Register(sess={self.session_id}: {self.status} v{self.version})"


class StudentAttendanceRecord(TimestampedModel):
    """Per-student attendance row for a concrete ClassSession.

    Attendance % calculation rule:
    - Attended = PRESENT + LATE
    - Countable denominator = PRESENT + LATE + ABSENT (EXCUSED and UNMARKED excluded)
    """

    class Status(models.TextChoices):
        UNMARKED = "UNMARKED", "Unmarked"
        PRESENT = "PRESENT", "Present"
        ABSENT = "ABSENT", "Absent"
        LATE = "LATE", "Late"
        EXCUSED = "EXCUSED", "Excused"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="student_attendance_records"
    )
    register = models.ForeignKey(
        StudentAttendanceRegister, on_delete=models.PROTECT, related_name="records"
    )
    session = models.ForeignKey(
        "academics.ClassSession", on_delete=models.PROTECT, related_name="student_attendance_records"
    )
    enrollment = models.ForeignKey(
        "academics.BatchEnrollment",
        on_delete=models.PROTECT,
        related_name="attendance_records",
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile",
        on_delete=models.PROTECT,
        related_name="attendance_records",
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.UNMARKED, db_index=True
    )
    qr_checked_in = models.BooleanField(default=False)
    qr_checked_in_at = models.DateTimeField(null=True, blank=True)
    marked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="marked_student_attendance",
    )
    marked_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "attendance_student_record"
        ordering = ["student_profile__full_name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_sar_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "session", "enrollment"],
                name="uq_sar_inst_sess_enrollment",
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "student_profile", "status"], name="idx_sar_stu_st"),
            models.Index(fields=["institute", "register"], name="idx_sar_reg"),
        ]

    def __str__(self) -> str:
        return f"StuAtt({self.student_profile_id} @ {self.session_id}: {self.status})"


class AttendanceQrToken(TimestampedModel):
    """Short-lived, rotating, opaque QR check-in token bound strictly to (institute, session).

    Contains ZERO PII and ZERO permanent credentials.
    """

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="attendance_qr_tokens"
    )
    session = models.ForeignKey(
        "academics.ClassSession", on_delete=models.PROTECT, related_name="qr_tokens"
    )
    token_hash = models.CharField(max_length=64, unique=True)
    is_active = models.BooleanField(default=True, db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="generated_qr_tokens"
    )

    class Meta:
        db_table = "attendance_qr_token"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_qr_tok_inst_id"),
        ]

    def __str__(self) -> str:
        return f"QrToken(sess={self.session_id}, active={self.is_active})"


class AttendanceQrCheckIn(TimestampedModel):
    """Student QR scan evidence — does NOT automatically prove full attendance until teacher verifies."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="attendance_qr_checkins"
    )
    session = models.ForeignKey(
        "academics.ClassSession", on_delete=models.PROTECT, related_name="qr_checkins"
    )
    qr_token = models.ForeignKey(
        AttendanceQrToken, on_delete=models.PROTECT, related_name="checkins"
    )
    enrollment = models.ForeignKey(
        "academics.BatchEnrollment", on_delete=models.PROTECT, related_name="qr_checkins"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="qr_checkins"
    )
    checked_in_at = models.DateTimeField()
    verified_by_teacher = models.BooleanField(default=False)

    class Meta:
        db_table = "attendance_qr_checkin"
        ordering = ["-checked_in_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "session", "student_profile"],
                name="uq_qr_ci_inst_sess_stu",
            )
        ]

    def __str__(self) -> str:
        return f"QrCheckIn({self.student_profile_id} @ {self.session_id})"


class StudentAttendanceCorrection(TimestampedModel):
    class ReviewStatus(models.TextChoices):
        PENDING = "PENDING", "Pending Review"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="student_attendance_corrections"
    )
    record = models.ForeignKey(
        StudentAttendanceRecord, on_delete=models.PROTECT, related_name="corrections"
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="requested_stu_corrections"
    )
    original_status = models.CharField(max_length=16)
    proposed_status = models.CharField(
        max_length=16,
        choices=[
            (StudentAttendanceRecord.Status.PRESENT, "Present"),
            (StudentAttendanceRecord.Status.ABSENT, "Absent"),
            (StudentAttendanceRecord.Status.LATE, "Late"),
            (StudentAttendanceRecord.Status.EXCUSED, "Excused"),
        ],
    )
    reason = models.CharField(max_length=255)
    review_status = models.CharField(
        max_length=16, choices=ReviewStatus.choices, default=ReviewStatus.PENDING, db_index=True
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reviewed_stu_corrections",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.CharField(max_length=255, blank=True, default="")
    final_status = models.CharField(max_length=16, blank=True, default="")

    class Meta:
        db_table = "attendance_student_correction"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"StuCorrection({self.record_id}: {self.original_status}->{self.proposed_status} [{self.review_status}])"
