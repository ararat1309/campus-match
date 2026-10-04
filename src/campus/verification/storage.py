"""Private local adapter for development. Never mounted as static content."""

import io
import os
import uuid
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_BYTES = 5 * 1024 * 1024


def sanitize_image(raw: bytes) -> bytes:
    if not raw or len(raw) > MAX_BYTES:
        raise ValueError("Image must be between 1 byte and 5 MB")
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as source:
            if source.width * source.height > 24_000_000:
                raise ValueError("Image exceeds 24 megapixels")
            if getattr(source, "n_frames", 1) != 1:
                raise ValueError("Animated images are not accepted")
            source.load()
            picture = ImageOps.exif_transpose(source).convert("RGB")
            picture.thumbnail((2400, 2400))
            # A fresh image strips EXIF, GPS, comments and embedded profiles.
            clean = Image.new("RGB", picture.size)
            clean.paste(picture)
            output = io.BytesIO()
            clean.save(output, format="JPEG", quality=90)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise ValueError("Unreadable image") from error


class LocalDocumentStore:
    def __init__(self, directory: Path):
        self.directory = directory.resolve()

    def path(self, key: str) -> Path:
        return self.directory / f"{uuid.UUID(key)}.jpg"

    def put(self, key: str, data: bytes):
        self.directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(self.directory, 0o700)
        with os.fdopen(
            os.open(self.path(key), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb"
        ) as file:
            file.write(data)

    def delete(self, key: str | None):
        if key:
            self.path(key).unlink(missing_ok=True)
