from __future__ import annotations

from pathlib import PurePosixPath
from typing import BinaryIO
import unicodedata
from zipfile import BadZipFile, ZipFile

from app.core.exceptions import FileValidationError


ALLOWED_FILE_TYPES: dict[str, tuple[str, frozenset[str]]] = {
    "pdf": ("application/pdf", frozenset({"application/pdf"})),
    "doc": ("application/msword", frozenset({"application/msword"})),
    "docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        frozenset(
            {
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/zip",
                "application/x-zip-compressed",
            }
        ),
    ),
    "ppt": ("application/vnd.ms-powerpoint", frozenset({"application/vnd.ms-powerpoint"})),
    "pptx": (
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        frozenset(
            {
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                "application/zip",
                "application/x-zip-compressed",
            }
        ),
    ),
    "zip": (
        "application/zip",
        frozenset({"application/zip", "application/x-zip-compressed"}),
    ),
    "mp4": ("video/mp4", frozenset({"video/mp4"})),
}
GENERIC_MIME_TYPES = frozenset({"", "application/octet-stream"})
OLE_SIGNATURE = bytes.fromhex("D0CF11E0A1B11AE1")


def clean_original_filename(filename: str | None) -> str:
    normalized = unicodedata.normalize("NFC", filename or "").replace("\\", "/")
    basename = PurePosixPath(normalized).name
    cleaned = "".join(character for character in basename if character >= " " and character != "\x7f")
    cleaned = cleaned.strip().rstrip(". ")
    if not cleaned or cleaned in {".", ".."}:
        raise FileValidationError("A valid filename is required.")

    suffix = PurePosixPath(cleaned).suffix
    if len(cleaned) > 255:
        stem_limit = max(1, 255 - len(suffix))
        cleaned = f"{cleaned[:-len(suffix)][:stem_limit]}{suffix}" if suffix else cleaned[:255]
    return cleaned


def extension_for(filename: str) -> str:
    extension = PurePosixPath(filename).suffix.removeprefix(".").casefold()
    if extension not in ALLOWED_FILE_TYPES:
        raise FileValidationError("File type is not supported.")
    return extension


class FileValidator:
    @staticmethod
    def supported_extensions() -> list[str]:
        return list(ALLOWED_FILE_TYPES)

    def validate(self, file_data: BinaryIO, extension: str, declared_mime: str | None) -> str:
        canonical_mime, accepted_mimes = ALLOWED_FILE_TYPES[extension]
        normalized_mime = (declared_mime or "").split(";", 1)[0].strip().casefold()
        if normalized_mime not in GENERIC_MIME_TYPES and normalized_mime not in accepted_mimes:
            raise FileValidationError("The uploaded content does not match its file type.")

        try:
            if extension == "pdf":
                valid = file_data.read(5) == b"%PDF-"
            elif extension in {"doc", "ppt"}:
                valid = file_data.read(8) == OLE_SIGNATURE
            elif extension in {"docx", "pptx"}:
                valid = self._validate_ooxml(file_data, extension)
            elif extension == "zip":
                valid = self._validate_zip(file_data)
            else:
                valid = self._validate_mp4(file_data)
        finally:
            file_data.seek(0)

        if not valid:
            raise FileValidationError("The uploaded content does not match its file type.")
        return canonical_mime

    @staticmethod
    def _validate_zip(file_data: BinaryIO) -> bool:
        try:
            with ZipFile(file_data) as archive:
                archive.infolist()
            return True
        except (BadZipFile, OSError, ValueError):
            return False

    @staticmethod
    def _validate_ooxml(file_data: BinaryIO, extension: str) -> bool:
        required_prefix = "word/" if extension == "docx" else "ppt/"
        required_main = "word/document.xml" if extension == "docx" else "ppt/presentation.xml"
        try:
            with ZipFile(file_data) as archive:
                names = set(archive.namelist())
                return (
                    "[Content_Types].xml" in names
                    and required_main in names
                    and any(name.startswith(required_prefix) for name in names)
                )
        except (BadZipFile, OSError, ValueError):
            return False

    @staticmethod
    def _validate_mp4(file_data: BinaryIO) -> bool:
        header = file_data.read(32)
        if len(header) < 12 or header[4:8] != b"ftyp":
            return False
        box_size = int.from_bytes(header[:4], "big")
        return box_size >= 12
