"""Optional expired-security-state maintenance; dry run unless --apply is given."""
import argparse
from datetime import timedelta
from sqlalchemy import delete, func, select
from app.core.identity_security import utcnow
from app.db.session import SessionLocal
from app.models.identity import AccountToken, OAuthAttempt, UserSession


def purge_expired_identity(db, *, apply=False, retention_days=7):
    if retention_days < 7:
        raise ValueError("Retain expired identity state for at least seven days")
    cutoff = utcnow() - timedelta(days=retention_days)
    counts = {}
    for model in (AccountToken, OAuthAttempt, UserSession):
        predicate = model.expires_at < cutoff
        counts[model.__tablename__] = db.scalar(select(func.count()).select_from(model).where(predicate)) or 0
        if apply:
            db.execute(delete(model).where(predicate))
    if apply:
        # Refresh credentials cascade only with already-expired sessions.
        db.commit()
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Delete eligible expired security state")
    parser.add_argument("--retention-days", type=int, default=7)
    args = parser.parse_args()
    with SessionLocal() as db:
        counts = purge_expired_identity(db, apply=args.apply, retention_days=args.retention_days)
    print(("Removed" if args.apply else "Dry-run eligible counts") + ": " +
          ", ".join(f"{name}={count}" for name, count in counts.items()))
    print("Current sessions, identities, users, lecturer requests, and learning/history data are preserved.")


if __name__ == "__main__":
    main()
