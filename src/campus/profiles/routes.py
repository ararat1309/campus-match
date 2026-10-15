from datetime import UTC, datetime

from fastapi import APIRouter, Header, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from campus.auth.dependencies import current_user
from campus.dating.service import purge_dating
from campus.models import Profile, User, VerificationRequest
from campus.profiles.photos import delete_photo_files, purge_photos
from campus.profiles.schemas import ProfileInput, ProfileOutput
from campus.verification.service import (
    delete_document_files,
    invalidate,
    purge_user_documents,
    status_for,
)


def build_profile_router(engine, settings):
    router = APIRouter()

    @router.get("/profile", response_model=ProfileOutput | None)
    def get_profile(authorization: str | None = Header(default=None)):
        with engine.connect() as connection:
            user_id, _ = current_user(connection, authorization)
            row = (
                connection.execute(select(Profile.__table__).where(Profile.user_id == user_id))
                .mappings()
                .one_or_none()
            )
            if row is None:
                return None
            verified = status_for(connection, user_id)["access_granted"]
            return {
                **{key: row[key] for key in ProfileInput.model_fields},
                "university_verified": verified,
                "registration_complete": row["completed_at"] is not None,
                "visibility": "students"
                if row["completed_at"] is not None and verified
                else "private_draft",
            }

    @router.put("/profile", response_model=ProfileOutput)
    def save_profile(profile: ProfileInput, authorization: str | None = Header(default=None)):
        document_keys = []
        with engine.begin() as connection:
            user_id, _ = current_user(connection, authorization)
            connection.execute(select(User.id).where(User.id == user_id).with_for_update()).one()
            old = (
                connection.execute(select(Profile.__table__).where(Profile.user_id == user_id))
                .mappings()
                .first()
            )
            if old and old["completed_at"] is not None and profile.study_level is None:
                raise HTTPException(422, "Study level required")
            values = profile.model_dump()
            if old and any(old[key] != values[key] for key in ("display_name", "university_name")):
                invalidate(connection, user_id)
                document_keys = purge_user_documents(connection, user_id)
            connection.execute(
                insert(Profile)
                .values(user_id=user_id, **values)
                .on_conflict_do_update(
                    index_elements=[Profile.user_id],
                    set_={**values, "updated_at": datetime.now(UTC)},
                )
            )
            verified = status_for(connection, user_id)["access_granted"]
        delete_document_files(settings, document_keys)
        complete = bool(old and old["completed_at"])
        return {
            **profile.model_dump(),
            "university_verified": verified,
            "registration_complete": complete,
            "visibility": "students" if complete and verified else "private_draft",
        }

    @router.delete("/profile", status_code=204)
    def delete_profile(authorization: str | None = Header(default=None)):
        with engine.begin() as connection:
            user_id, _ = current_user(connection, authorization)
            connection.execute(select(User.id).where(User.id == user_id).with_for_update()).one()
            invalidate(connection, user_id)
            document_keys = purge_user_documents(connection, user_id)
            connection.execute(
                delete(VerificationRequest).where(VerificationRequest.user_id == user_id)
            )
            purge_dating(connection, user_id)
            photo_ids = purge_photos(connection, user_id)
            connection.execute(delete(Profile).where(Profile.user_id == user_id))
        delete_document_files(settings, document_keys)
        delete_photo_files(settings, photo_ids)

    return router
