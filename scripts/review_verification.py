"""Local operator workflow; no reviewer credentials or approval route in the browser."""

import argparse
import uuid

from sqlalchemy import select

from campus.config import Settings
from campus.db import make_engine
from campus.models import VerificationRequest
from campus.verification.service import cleanup, review
from campus.verification.storage import LocalDocumentStore


def main():
    parser = argparse.ArgumentParser(description="Review local MSMA student documents")
    parser.add_argument("action", choices=["list", "approve", "reject", "cleanup"])
    parser.add_argument("--id", type=uuid.UUID)
    parser.add_argument("--reviewer")
    parser.add_argument("--reason", default="")
    args = parser.parse_args()
    settings = Settings()
    if settings.environment not in {"development", "test"}:
        parser.error("Local verification is unavailable outside development/test")
    engine = make_engine(settings)
    try:
        cleanup(engine, settings)
        if args.action == "list":
            with engine.connect() as connection:
                for row in connection.execute(
                    select(VerificationRequest.__table__).where(
                        VerificationRequest.status == "pending"
                    )
                ).mappings():
                    print(row["id"], row["kind"], row["display_name"], row["university_name"])
                    print(
                        LocalDocumentStore(settings.verification_directory).path(
                            row["document_key"]
                        )
                    )
        elif args.action != "cleanup":
            if not args.id or not args.reviewer:
                parser.error("--id and --reviewer required")
            review(
                engine,
                settings,
                args.id,
                "approved" if args.action == "approve" else "rejected",
                args.reviewer,
                args.reason,
            )
            print("Review saved; document removed.")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
