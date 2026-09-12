"""Course membership, teaching workspace, and explicit resource audience.

Existing resources remain PUBLIC. A downgrade refuses to remove the access
boundary while COURSE resources exist; restore a backup or deliberately resolve
their audience first. No applied Phase 1-9 revision is modified.
"""
from alembic import op
import sqlalchemy as sa

revision = "20260912_0007"
down_revision = "20260911_0006"
branch_labels = None
depends_on = None

# Fixed PostgreSQL DDL captured for this revision, never imported from live models.
SCHEMA_SQL = (
    "\nCREATE TABLE academic_terms (\n\tid SERIAL NOT NULL, \n\tname VARCHAR(120) NOT NULL, \n\tcode VARCHAR(30) NOT NULL, \n\tstart_date DATE NOT NULL, \n\tend_date DATE NOT NULL, \n\tis_active BOOLEAN DEFAULT true NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_academic_terms PRIMARY KEY (id), \n\tCONSTRAINT ck_academic_terms_term_dates CHECK (start_date < end_date), \n\tCONSTRAINT uq_academic_terms_code UNIQUE (code)\n)\n\n",
    "\nCREATE TABLE courses (\n\tid SERIAL NOT NULL, \n\tsubject_id INTEGER NOT NULL, \n\tacademic_term_id INTEGER NOT NULL, \n\tcode VARCHAR(30) NOT NULL, \n\tsection VARCHAR(60) NOT NULL, \n\ttitle VARCHAR(180) NOT NULL, \n\tdescription TEXT, \n\tenrollment_mode VARCHAR(30) DEFAULT 'closed' NOT NULL, \n\tjoin_code VARCHAR(24) NOT NULL, \n\tstatus VARCHAR(20) DEFAULT 'active' NOT NULL, \n\tcreated_by INTEGER NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_courses PRIMARY KEY (id), \n\tCONSTRAINT uq_courses_term_code_section UNIQUE (academic_term_id, code, section), \n\tCONSTRAINT ck_courses_course_status CHECK (status IN ('active', 'archived')), \n\tCONSTRAINT ck_courses_enrollment_mode CHECK (enrollment_mode IN ('open_with_code', 'approval_required', 'closed')), \n\tCONSTRAINT fk_courses_subject_id_subjects FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_courses_academic_term_id_academic_terms FOREIGN KEY(academic_term_id) REFERENCES academic_terms (id) ON DELETE RESTRICT, \n\tCONSTRAINT uq_courses_join_code UNIQUE (join_code), \n\tCONSTRAINT fk_courses_created_by_users FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_courses_subject_id ON courses (subject_id)",
    "CREATE INDEX ix_courses_term_status ON courses (academic_term_id, status)",
    "\nCREATE TABLE course_announcements (\n\tid SERIAL NOT NULL, \n\tcourse_id INTEGER NOT NULL, \n\tauthor_id INTEGER NOT NULL, \n\ttitle VARCHAR(180) NOT NULL, \n\tbody TEXT NOT NULL, \n\tis_pinned BOOLEAN DEFAULT false NOT NULL, \n\tis_archived BOOLEAN DEFAULT false NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_course_announcements PRIMARY KEY (id), \n\tCONSTRAINT fk_course_announcements_course_id_courses FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_course_announcements_author_id_users FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_announcements_course_pinned_time ON course_announcements (course_id, is_pinned, created_at)",
    "\nCREATE TABLE course_enrollments (\n\tid SERIAL NOT NULL, \n\tcourse_id INTEGER NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\tstatus VARCHAR(20) DEFAULT 'pending' NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_course_enrollments PRIMARY KEY (id), \n\tCONSTRAINT uq_course_enrollment UNIQUE (course_id, user_id), \n\tCONSTRAINT ck_course_enrollments_enrollment_status CHECK (status IN ('pending', 'active', 'removed')), \n\tCONSTRAINT fk_course_enrollments_course_id_courses FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_course_enrollments_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_course_enrollments_course_status ON course_enrollments (course_id, status)",
    "CREATE INDEX ix_course_enrollments_user_status ON course_enrollments (user_id, status)",
    "\nCREATE TABLE course_instructors (\n\tid SERIAL NOT NULL, \n\tcourse_id INTEGER NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\tis_active BOOLEAN DEFAULT true NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_course_instructors PRIMARY KEY (id), \n\tCONSTRAINT uq_course_instructor UNIQUE (course_id, user_id), \n\tCONSTRAINT fk_course_instructors_course_id_courses FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_course_instructors_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_course_instructors_course_id ON course_instructors (course_id)",
    "CREATE INDEX ix_course_instructors_user_active ON course_instructors (user_id, is_active)",
    "\nCREATE TABLE course_schedules (\n\tid SERIAL NOT NULL, \n\tcourse_id INTEGER NOT NULL, \n\tday_of_week INTEGER NOT NULL, \n\tstart_time TIME WITHOUT TIME ZONE NOT NULL, \n\tend_time TIME WITHOUT TIME ZONE NOT NULL, \n\tlocation VARCHAR(180) NOT NULL, \n\teffective_start_date DATE NOT NULL, \n\teffective_end_date DATE NOT NULL, \n\tis_active BOOLEAN DEFAULT true NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_course_schedules PRIMARY KEY (id), \n\tCONSTRAINT ck_course_schedules_schedule_weekday CHECK (day_of_week BETWEEN 0 AND 6), \n\tCONSTRAINT ck_course_schedules_schedule_times CHECK (start_time < end_time), \n\tCONSTRAINT ck_course_schedules_schedule_dates CHECK (effective_start_date <= effective_end_date), \n\tCONSTRAINT fk_course_schedules_course_id_courses FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_course_schedules_course_id ON course_schedules (course_id)",
    "\nCREATE TABLE resource_courses (\n\tresource_id INTEGER NOT NULL, \n\tcourse_id INTEGER NOT NULL, \n\tCONSTRAINT pk_resource_courses PRIMARY KEY (resource_id, course_id), \n\tCONSTRAINT fk_resource_courses_resource_id_resources FOREIGN KEY(resource_id) REFERENCES resources (id) ON DELETE CASCADE, \n\tCONSTRAINT fk_resource_courses_course_id_courses FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_resource_courses_course_id ON resource_courses (course_id)",
    "\nCREATE TABLE resource_questions (\n\tid SERIAL NOT NULL, \n\tresource_id INTEGER NOT NULL, \n\tcourse_id INTEGER, \n\tauthor_id INTEGER NOT NULL, \n\ttitle VARCHAR(180) NOT NULL, \n\tbody TEXT NOT NULL, \n\tstatus VARCHAR(20) DEFAULT 'open' NOT NULL, \n\tis_pinned BOOLEAN DEFAULT false NOT NULL, \n\tis_hidden BOOLEAN DEFAULT false NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_resource_questions PRIMARY KEY (id), \n\tCONSTRAINT ck_resource_questions_question_status CHECK (status IN ('open', 'resolved')), \n\tCONSTRAINT fk_resource_questions_resource_id_resources FOREIGN KEY(resource_id) REFERENCES resources (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_resource_questions_course_id_courses FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_resource_questions_author_id_users FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_questions_course_status_time ON resource_questions (course_id, status, created_at)",
    "CREATE INDEX ix_questions_resource_course ON resource_questions (resource_id, course_id)",
    "\nCREATE TABLE course_schedule_overrides (\n\tid SERIAL NOT NULL, \n\tschedule_id INTEGER NOT NULL, \n\tdate DATE NOT NULL, \n\tstatus VARCHAR(20) NOT NULL, \n\treplacement_start_time TIME WITHOUT TIME ZONE, \n\treplacement_end_time TIME WITHOUT TIME ZONE, \n\treplacement_location VARCHAR(180), \n\tnote VARCHAR(500), \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_course_schedule_overrides PRIMARY KEY (id), \n\tCONSTRAINT uq_schedule_override_date UNIQUE (schedule_id, date), \n\tCONSTRAINT ck_course_schedule_overrides_override_status CHECK (status IN ('cancelled', 'changed')), \n\tCONSTRAINT ck_course_schedule_overrides_override_times CHECK ((replacement_start_time IS NULL AND replacement_end_time IS NULL) OR (replacement_start_time IS NOT NULL AND replacement_end_time IS NOT NULL AND replacement_start_time < replacement_end_time)), \n\tCONSTRAINT fk_course_schedule_overrides_schedule_id_course_schedules FOREIGN KEY(schedule_id) REFERENCES course_schedules (id) ON DELETE RESTRICT\n)\n\n",
    "\nCREATE TABLE notifications (\n\tid SERIAL NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\ttype VARCHAR(60) NOT NULL, \n\ttitle VARCHAR(180) NOT NULL, \n\tmessage VARCHAR(500) NOT NULL, \n\tcourse_id INTEGER, \n\tresource_id INTEGER, \n\tquestion_id INTEGER, \n\tread_at TIMESTAMP WITH TIME ZONE, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_notifications PRIMARY KEY (id), \n\tCONSTRAINT fk_notifications_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, \n\tCONSTRAINT fk_notifications_course_id_courses FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE SET NULL, \n\tCONSTRAINT fk_notifications_resource_id_resources FOREIGN KEY(resource_id) REFERENCES resources (id) ON DELETE SET NULL, \n\tCONSTRAINT fk_notifications_question_id_resource_questions FOREIGN KEY(question_id) REFERENCES resource_questions (id) ON DELETE SET NULL\n)\n\n",
    "CREATE INDEX ix_notifications_user_read_time ON notifications (user_id, read_at, created_at)",
    "\nCREATE TABLE resource_question_replies (\n\tid SERIAL NOT NULL, \n\tquestion_id INTEGER NOT NULL, \n\tauthor_id INTEGER NOT NULL, \n\tbody TEXT NOT NULL, \n\tis_hidden BOOLEAN DEFAULT false NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_resource_question_replies PRIMARY KEY (id), \n\tCONSTRAINT fk_resource_question_replies_question_id_resource_questions FOREIGN KEY(question_id) REFERENCES resource_questions (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_resource_question_replies_author_id_users FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_resource_question_replies_question_id ON resource_question_replies (question_id)",
)


def upgrade():
    op.add_column("resources", sa.Column("visibility", sa.String(20), server_default="public", nullable=False))
    op.create_check_constraint(op.f("ck_resources_resource_visibility"), "resources", "visibility IN ('public', 'course')")
    op.create_index("ix_resources_visibility", "resources", ["visibility"])
    for statement in SCHEMA_SQL:
        op.execute(statement)


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM resources WHERE visibility = 'course')")):
        raise RuntimeError("Cannot remove course authorization while course-only resources exist. Restore a backup or explicitly resolve their audience first.")
    op.drop_table("resource_question_replies")
    op.drop_table("notifications")
    op.drop_table("course_schedule_overrides")
    op.drop_table("resource_questions")
    op.drop_table("resource_courses")
    op.drop_table("course_schedules")
    op.drop_table("course_instructors")
    op.drop_table("course_enrollments")
    op.drop_table("course_announcements")
    op.drop_table("courses")
    op.drop_table("academic_terms")
    op.drop_index("ix_resources_visibility", table_name="resources")
    op.drop_constraint(op.f("ck_resources_resource_visibility"), "resources", type_="check")
    op.drop_column("resources", "visibility")
