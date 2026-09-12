"""Account identity and revocable sessions. Existing users remain verified."""
from alembic import op
import sqlalchemy as sa

revision = "20260912_0008"
down_revision = "20260912_0007"
branch_labels = None
depends_on = None

# Frozen PostgreSQL DDL, independent of future application model changes.
SCHEMA_SQL = (
    "\nCREATE TABLE account_tokens (\n\ttoken_hash VARCHAR(64) NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\tpurpose VARCHAR(30) NOT NULL, \n\temail VARCHAR(320) NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\texpires_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tconsumed_at TIMESTAMP WITH TIME ZONE, \n\tCONSTRAINT pk_account_tokens PRIMARY KEY (token_hash), \n\tCONSTRAINT ck_account_tokens_account_token_purpose CHECK (purpose IN ('verify_email', 'reset_password')), \n\tCONSTRAINT fk_account_tokens_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE\n)\n\n",
    "CREATE INDEX ix_account_tokens_expires_at ON account_tokens (expires_at)",
    "CREATE INDEX ix_account_tokens_user_purpose ON account_tokens (user_id, purpose)",
    "\nCREATE TABLE external_identities (\n\tid SERIAL NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\tprovider VARCHAR(20) NOT NULL, \n\tsubject VARCHAR(255) NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_external_identities PRIMARY KEY (id), \n\tCONSTRAINT uq_external_provider_subject UNIQUE (provider, subject), \n\tCONSTRAINT uq_external_user_provider UNIQUE (user_id, provider), \n\tCONSTRAINT ck_external_identities_external_provider CHECK (provider = 'google'), \n\tCONSTRAINT fk_external_identities_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE\n)\n\n",
    "\nCREATE TABLE lecturer_access_requests (\n\tid SERIAL NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\treason TEXT NOT NULL, \n\tdepartment VARCHAR(120), \n\tstaff_identifier VARCHAR(80), \n\tstatus VARCHAR(20) DEFAULT 'pending' NOT NULL, \n\treviewer_id INTEGER, \n\treview_reason VARCHAR(1000), \n\treviewed_at TIMESTAMP WITH TIME ZONE, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_lecturer_access_requests PRIMARY KEY (id), \n\tCONSTRAINT ck_lecturer_access_requests_lecturer_request_status CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')), \n\tCONSTRAINT fk_lecturer_access_requests_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_lecturer_access_requests_reviewer_id_users FOREIGN KEY(reviewer_id) REFERENCES users (id) ON DELETE RESTRICT\n)\n\n",
    "CREATE INDEX ix_lecturer_access_requests_user_id ON lecturer_access_requests (user_id)",
    "CREATE INDEX ix_lecturer_requests_status_created ON lecturer_access_requests (status, created_at)",
    "CREATE UNIQUE INDEX uq_lecturer_request_pending ON lecturer_access_requests (user_id) WHERE status = 'pending'",
    "\nCREATE TABLE user_sessions (\n\tid VARCHAR(36) NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tlast_seen_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\texpires_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\trevoked_at TIMESTAMP WITH TIME ZONE, \n\tdevice_label VARCHAR(100) NOT NULL, \n\tauth_method VARCHAR(20) NOT NULL, \n\tremember_me BOOLEAN NOT NULL, \n\tCONSTRAINT pk_user_sessions PRIMARY KEY (id), \n\tCONSTRAINT fk_user_sessions_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE\n)\n\n",
    "CREATE INDEX ix_user_sessions_user_expiry ON user_sessions (user_id, expires_at)",
    "\nCREATE TABLE oauth_attempts (\n\tstate_hash VARCHAR(64) NOT NULL, \n\tuser_id INTEGER, \n\tsession_id VARCHAR(36), \n\texpires_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tconsumed_at TIMESTAMP WITH TIME ZONE, \n\tCONSTRAINT pk_oauth_attempts PRIMARY KEY (state_hash), \n\tCONSTRAINT fk_oauth_attempts_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, \n\tCONSTRAINT fk_oauth_attempts_session_id_user_sessions FOREIGN KEY(session_id) REFERENCES user_sessions (id) ON DELETE CASCADE\n)\n\n",
    "CREATE INDEX ix_oauth_attempts_expires_at ON oauth_attempts (expires_at)",
    "\nCREATE TABLE refresh_credentials (\n\ttoken_hash VARCHAR(64) NOT NULL, \n\tsession_id VARCHAR(36) NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tused_at TIMESTAMP WITH TIME ZONE, \n\tCONSTRAINT pk_refresh_credentials PRIMARY KEY (token_hash), \n\tCONSTRAINT fk_refresh_credentials_session_id_user_sessions FOREIGN KEY(session_id) REFERENCES user_sessions (id) ON DELETE CASCADE\n)\n\n",
    "CREATE INDEX ix_refresh_credentials_session_id ON refresh_credentials (session_id)",
)


def upgrade():
    op.alter_column("users", "hashed_password", existing_type=sa.String(255), nullable=True)
    for column in ("email_verified_at", "last_login_at", "password_changed_at"):
        op.add_column("users", sa.Column(column, sa.DateTime(timezone=True), nullable=True))
    # Trust the pre-Phase-11 account population; never lock existing users out.
    op.execute("UPDATE users SET email_verified_at = now()")
    for statement in SCHEMA_SQL:
        op.execute(statement)


def downgrade():
    bind = op.get_bind()
    if bind.scalar(sa.text("SELECT EXISTS (SELECT 1 FROM users WHERE hashed_password IS NULL OR email_verified_at IS NULL)")):
        raise RuntimeError("Cannot downgrade while Google-only or unverified accounts exist. Restore a reviewed backup instead.")
    if bind.scalar(sa.text("SELECT EXISTS (SELECT 1 FROM user_sessions)")):
        raise RuntimeError("Cannot remove session revocation while session records exist. Restore a reviewed backup instead.")
    op.drop_table("refresh_credentials")
    op.drop_table("oauth_attempts")
    op.drop_table("user_sessions")
    op.drop_table("lecturer_access_requests")
    op.drop_table("external_identities")
    op.drop_table("account_tokens")
    for column in ("password_changed_at", "last_login_at", "email_verified_at"):
        op.drop_column("users", column)
    op.alter_column("users", "hashed_password", existing_type=sa.String(255), nullable=False)
