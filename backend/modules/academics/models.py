from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from modules.common.models import TimestampedModel


class AcademicYear(TimestampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        ACTIVE = "ACTIVE", "Active"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="academic_years"
    )
    code = models.CharField(max_length=32)
    name = models.CharField(max_length=120)
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )

    class Meta:
        db_table = "academics_academic_year"
        ordering = ["-start_date"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_ay_inst_id"),
            models.UniqueConstraint(fields=["institute", "code"], name="uq_ay_inst_code"),
            models.CheckConstraint(condition=Q(end_date__gt=F("start_date")), name="chk_ay_dates"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class Course(TimestampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        ACTIVE = "ACTIVE", "Active"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="courses"
    )
    code = models.CharField(max_length=32)
    name = models.CharField(max_length=150)
    academic_level = models.CharField(max_length=80, blank=True, default="")
    description = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )

    class Meta:
        db_table = "academics_course"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_course_inst_id"),
            models.UniqueConstraint(fields=["institute", "code"], name="uq_course_inst_code"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class Subject(TimestampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="subjects"
    )
    code = models.CharField(max_length=32)
    name = models.CharField(max_length=120)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )

    class Meta:
        db_table = "academics_subject"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_subject_inst_id"),
            models.UniqueConstraint(fields=["institute", "code"], name="uq_subject_inst_code"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class CourseSubject(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="course_subjects"
    )
    course = models.ForeignKey(Course, on_delete=models.PROTECT, related_name="course_subjects")
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name="subject_courses")
    is_mandatory = models.BooleanField(default=True)
    display_order = models.PositiveSmallIntegerField(default=1)

    class Meta:
        db_table = "academics_course_subject"
        ordering = ["display_order", "subject__name"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "course", "subject"], name="uq_cs_inst_course_subj"
            )
        ]

    def __str__(self) -> str:
        return f"{self.course_id}:{self.subject_id}"


class Classroom(TimestampedModel):
    class RoomType(models.TextChoices):
        PHYSICAL = "PHYSICAL", "Physical Classroom"
        LAB = "LAB", "Laboratory"
        AUDITORIUM = "AUDITORIUM", "Seminar / Hall"
        VIRTUAL = "VIRTUAL", "Virtual Slot"

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        INACTIVE = "INACTIVE", "Inactive"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="classrooms"
    )
    branch = models.ForeignKey("tenants.Branch", on_delete=models.PROTECT, related_name="classrooms")
    code = models.CharField(max_length=32)
    name = models.CharField(max_length=120)
    capacity = models.PositiveIntegerField(default=40)
    room_type = models.CharField(
        max_length=24, choices=RoomType.choices, default=RoomType.PHYSICAL
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )

    class Meta:
        db_table = "academics_classroom"
        ordering = ["branch__code", "name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_classroom_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "branch", "code"], name="uq_classroom_inst_branch_code"
            ),
            models.CheckConstraint(condition=Q(capacity__gt=0), name="chk_classroom_capacity_pos"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class Batch(TimestampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        ACTIVE = "ACTIVE", "Active"
        COMPLETED = "COMPLETED", "Completed"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="batches"
    )
    branch = models.ForeignKey("tenants.Branch", on_delete=models.PROTECT, related_name="batches")
    academic_year = models.ForeignKey(
        AcademicYear, on_delete=models.PROTECT, related_name="batches"
    )
    course = models.ForeignKey(Course, on_delete=models.PROTECT, related_name="batches")
    code = models.CharField(max_length=48)
    name = models.CharField(max_length=150)
    capacity = models.PositiveIntegerField(default=40)
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )

    class Meta:
        db_table = "academics_batch"
        ordering = ["-start_date", "name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_batch_inst_id"),
            models.UniqueConstraint(fields=["institute", "code"], name="uq_batch_inst_code"),
            models.CheckConstraint(condition=Q(capacity__gt=0), name="chk_batch_capacity_pos"),
            models.CheckConstraint(condition=Q(end_date__gte=F("start_date")), name="chk_batch_dates"),
        ]
        indexes = [
            models.Index(fields=["institute", "branch", "status"], name="idx_batch_inst_br_st"),
            models.Index(fields=["institute", "academic_year"], name="idx_batch_inst_ay"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class TeacherProfile(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="teacher_profiles"
    )
    membership = models.OneToOneField(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="teacher_profile",
    )
    employee_code = models.CharField(max_length=48, blank=True, default="")
    qualification = models.CharField(max_length=150, blank=True, default="")
    specialization = models.CharField(max_length=150, blank=True, default="")
    bio = models.TextField(blank=True, default="")

    class Meta:
        db_table = "academics_teacher_profile"
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_teacher_prof_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "membership"], name="uq_teacher_prof_inst_mem"
            ),
        ]

    def __str__(self) -> str:
        return f"TeacherProfile({self.membership_id})"


class TeacherSubjectExpertise(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="teacher_expertise"
    )
    teacher_profile = models.ForeignKey(
        TeacherProfile, on_delete=models.CASCADE, related_name="expertise_items"
    )
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name="expert_teachers")

    class Meta:
        db_table = "academics_teacher_expertise"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "teacher_profile", "subject"],
                name="uq_teacher_exp_inst_prof_subj",
            )
        ]

    def __str__(self) -> str:
        return f"{self.teacher_profile_id}:{self.subject_id}"


class TeacherAssignment(TimestampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        ENDED = "ENDED", "Ended"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="teacher_assignments"
    )
    teacher_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="teaching_assignments",
    )
    batch = models.ForeignKey(Batch, on_delete=models.PROTECT, related_name="teacher_assignments")
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name="teacher_assignments")
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    is_primary = models.BooleanField(default=True)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_teacher_assignments"
    )

    class Meta:
        db_table = "academics_teacher_assignment"
        ordering = ["-effective_from"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_t_assign_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "teacher_membership", "batch", "subject"],
                condition=Q(status="ACTIVE"),
                name="uq_t_assign_active_tuple",
            ),
            models.CheckConstraint(
                condition=Q(effective_to__isnull=True) | Q(effective_to__gte=F("effective_from")),
                name="chk_t_assign_dates",
            ),
        ]
        indexes = [
            models.Index(
                fields=["institute", "teacher_membership", "status"],
                name="idx_t_assign_teacher_st",
            ),
            models.Index(fields=["institute", "batch", "status"], name="idx_t_assign_batch_st"),
        ]

    def __str__(self) -> str:
        return f"Assign({self.teacher_membership_id} -> {self.batch_id}/{self.subject_id})"


class BatchEnrollment(TimestampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        COMPLETED = "COMPLETED", "Completed"
        WITHDRAWN = "WITHDRAWN", "Withdrawn"
        TRANSFERRED_OUT = "TRANSFERRED_OUT", "Transferred Out"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="batch_enrollments"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="batch_enrollments"
    )
    batch = models.ForeignKey(Batch, on_delete=models.PROTECT, related_name="enrollments")
    enrolled_on = models.DateField()
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )
    transferred_from = models.ForeignKey(
        "self",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="transferred_to_records",
    )
    transfer_reason = models.CharField(max_length=255, blank=True, default="")
    fee_policy_note = models.CharField(
        max_length=255,
        blank=True,
        default="Existing student fee agreements remain unchanged unless explicitly updated by Finance.",
    )
    enrolled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_enrollments"
    )

    class Meta:
        db_table = "academics_batch_enrollment"
        ordering = ["-enrolled_on", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_enrollment_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "student_profile", "batch"],
                condition=Q(status="ACTIVE"),
                name="uq_enrollment_active_stu_batch",
            ),
            models.CheckConstraint(
                condition=Q(effective_to__isnull=True) | Q(effective_to__gte=F("effective_from")),
                name="chk_enrollment_dates",
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "batch", "status"], name="idx_enr_batch_st"),
            models.Index(fields=["institute", "student_profile", "status"], name="idx_enr_stu_st"),
        ]

    def __str__(self) -> str:
        return f"Enrollment({self.student_profile_id} in {self.batch_id}: {self.status})"


# ---------------- GATE F03: TIMETABLE & CLASS SESSIONS ---------------- #


class TimetableSlot(TimestampedModel):
    class TeachingMode(models.TextChoices):
        PHYSICAL = "PHYSICAL", "Physical"
        ONLINE = "ONLINE", "Online (Metadata Only — Gate F)"
        HYBRID = "HYBRID", "Hybrid (Metadata Only — Gate F)"

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        INACTIVE = "INACTIVE", "Inactive"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="timetable_slots"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="timetable_slots"
    )
    batch = models.ForeignKey(Batch, on_delete=models.PROTECT, related_name="timetable_slots")
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name="timetable_slots")
    teacher_membership = models.ForeignKey(
        "tenants.InstituteMembership", on_delete=models.PROTECT, related_name="timetable_slots"
    )
    classroom = models.ForeignKey(
        Classroom, on_delete=models.PROTECT, null=True, blank=True, related_name="timetable_slots"
    )
    day_of_week = models.PositiveSmallIntegerField(help_text="0=Monday .. 6=Sunday")
    start_time = models.TimeField()
    end_time = models.TimeField()
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    teaching_mode = models.CharField(
        max_length=16, choices=TeachingMode.choices, default=TeachingMode.PHYSICAL
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )

    class Meta:
        db_table = "academics_timetable_slot"
        ordering = ["day_of_week", "start_time"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_tt_slot_inst_id"),
            models.CheckConstraint(
                condition=Q(day_of_week__gte=0) & Q(day_of_week__lte=6),
                name="chk_tt_slot_dow",
            ),
            models.CheckConstraint(
                condition=Q(end_time__gt=F("start_time")), name="chk_tt_slot_times"
            ),
            models.CheckConstraint(
                condition=Q(effective_to__isnull=True) | Q(effective_to__gte=F("effective_from")),
                name="chk_tt_slot_dates",
            ),
        ]
        indexes = [
            models.Index(
                fields=["institute", "day_of_week", "status"], name="idx_tt_inst_dow_st"
            ),
            models.Index(fields=["institute", "batch", "status"], name="idx_tt_inst_batch_st"),
            models.Index(
                fields=["institute", "teacher_membership", "status"], name="idx_tt_inst_teach_st"
            ),
        ]

    def __str__(self) -> str:
        return f"Slot(dow={self.day_of_week} {self.start_time}-{self.end_time})"


class TimetableException(TimestampedModel):
    class ExceptionType(models.TextChoices):
        HOLIDAY = "HOLIDAY", "Holiday"
        CANCELLED_DAY = "CANCELLED_DAY", "Cancelled Schedule"
        SPECIAL_SCHEDULE = "SPECIAL_SCHEDULE", "Special Schedule"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="timetable_exceptions"
    )
    branch = models.ForeignKey(
        "tenants.Branch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="timetable_exceptions",
    )
    batch = models.ForeignKey(
        Batch,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="timetable_exceptions",
    )
    exception_date = models.DateField(db_index=True)
    exception_type = models.CharField(
        max_length=24, choices=ExceptionType.choices, default=ExceptionType.HOLIDAY
    )
    reason = models.CharField(max_length=255)

    class Meta:
        db_table = "academics_timetable_exception"
        ordering = ["-exception_date"]
        indexes = [
            models.Index(fields=["institute", "exception_date"], name="idx_tt_exc_inst_date"),
        ]

    def __str__(self) -> str:
        return f"Exception({self.exception_date}: {self.exception_type})"


class ClassSession(TimestampedModel):
    class Status(models.TextChoices):
        SCHEDULED = "SCHEDULED", "Scheduled"
        STARTED = "STARTED", "Started"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="class_sessions"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="class_sessions"
    )
    batch = models.ForeignKey(Batch, on_delete=models.PROTECT, related_name="class_sessions")
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name="class_sessions")
    timetable_slot = models.ForeignKey(
        TimetableSlot,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="generated_sessions",
    )
    teacher_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="scheduled_sessions",
    )
    substitute_teacher_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="substitute_sessions",
    )
    classroom = models.ForeignKey(
        Classroom, on_delete=models.PROTECT, null=True, blank=True, related_name="class_sessions"
    )
    teaching_mode = models.CharField(
        max_length=16,
        choices=TimetableSlot.TeachingMode.choices,
        default=TimetableSlot.TeachingMode.PHYSICAL,
    )
    scheduled_start_at = models.DateTimeField(db_index=True)
    scheduled_end_at = models.DateTimeField()
    actual_start_at = models.DateTimeField(null=True, blank=True)
    actual_end_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.SCHEDULED, db_index=True
    )
    topic = models.CharField(max_length=200, blank=True, default="")
    session_notes = models.TextField(blank=True, default="")
    cancellation_reason = models.CharField(max_length=255, blank=True, default="")
    reschedule_count = models.PositiveSmallIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_class_sessions"
    )

    class Meta:
        db_table = "academics_class_session"
        ordering = ["scheduled_start_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_class_sess_inst_id"),
            models.CheckConstraint(
                condition=Q(scheduled_end_at__gt=F("scheduled_start_at")),
                name="chk_class_sess_sched_times",
            ),
            models.CheckConstraint(
                condition=Q(actual_end_at__isnull=True)
                | Q(actual_start_at__isnull=True)
                | Q(actual_end_at__gte=F("actual_start_at")),
                name="chk_class_sess_actual_times",
            ),
        ]
        indexes = [
            models.Index(
                fields=["institute", "branch", "scheduled_start_at"],
                name="idx_sess_inst_br_start",
            ),
            models.Index(
                fields=["institute", "batch", "scheduled_start_at"],
                name="idx_sess_inst_batch_start",
            ),
            models.Index(
                fields=["institute", "teacher_membership", "scheduled_start_at"],
                name="idx_sess_inst_teach_start",
            ),
        ]

    @property
    def effective_teacher_membership_id(self):
        return self.substitute_teacher_membership_id or self.teacher_membership_id

    def __str__(self) -> str:
        return f"Session({self.batch_id} @ {self.scheduled_start_at.isoformat()} [{self.status}])"


class ClassSessionHistory(TimestampedModel):
    class EventType(models.TextChoices):
        CREATED = "CREATED", "Created"
        RESCHEDULED = "RESCHEDULED", "Rescheduled"
        SUBSTITUTE_ASSIGNED = "SUBSTITUTE_ASSIGNED", "Substitute Assigned"
        STARTED = "STARTED", "Started"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="class_session_history"
    )
    session = models.ForeignKey(
        ClassSession, on_delete=models.PROTECT, related_name="history_events"
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="session_history_actions"
    )
    event_type = models.CharField(max_length=24, choices=EventType.choices)
    previous_start_at = models.DateTimeField(null=True, blank=True)
    previous_end_at = models.DateTimeField(null=True, blank=True)
    new_start_at = models.DateTimeField(null=True, blank=True)
    new_end_at = models.DateTimeField(null=True, blank=True)
    reason = models.CharField(max_length=255, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "academics_class_session_history"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["institute", "session"], name="idx_sess_hist_inst_sess"),
        ]

    def __str__(self) -> str:
        return f"SessionHistory({self.session_id}: {self.event_type})"
