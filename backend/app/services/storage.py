from abc import ABC, abstractmethod
from dataclasses import dataclass
import os
from pathlib import Path
from typing import BinaryIO
from uuid import uuid4

from app.core.exceptions import FileTooLargeError, StorageOperationError


CHUNK_SIZE = 1024 * 1024


@dataclass(frozen=True)
class StagedFile:
    storage_key: str
    size: int


class StorageService(ABC):
    """Small boundary that lets local storage be replaced without changing API code."""

    @abstractmethod
    def stage(self, file_data: BinaryIO, max_bytes: int) -> StagedFile:
        """Stream an upload into temporary private storage while enforcing a size limit."""

    @abstractmethod
    def open(self, storage_key: str) -> BinaryIO:
        """Open a private object for streaming reads."""

    @abstractmethod
    def promote(self, staged_key: str, destination_key: str) -> None:
        """Move a validated staged object into its permanent private location."""

    @abstractmethod
    def quarantine(self, storage_key: str) -> str | None:
        """Move an object aside before a destructive database transaction."""

    @abstractmethod
    def restore(self, quarantined_key: str, destination_key: str) -> None:
        """Restore a quarantined object after a failed database transaction."""

    @abstractmethod
    def exists(self, storage_key: str) -> bool:
        """Return whether a private object currently exists."""

    @abstractmethod
    def delete(self, storage_key: str) -> None:
        """Delete a stored file if it exists."""

    def is_ready(self) -> bool:
        """Return whether the configured storage backend is currently usable."""
        return True

    def get_size(self, storage_key: str) -> int:
        """Object length without reading its contents; cloud backends may use HEAD."""
        with self.open(storage_key) as stream:
            return stream.seek(0, 2)

    def open_range(self, storage_key: str, start: int, length: int):
        """Open now, then yield at most length bytes. Implementable by object stores."""
        if start < 0 or length < 0:
            raise ValueError("Invalid byte range")
        stream = self.open(storage_key)
        try:
            stream.seek(start)
        except Exception:
            stream.close()
            raise
        return BoundedRead(stream, length)


class BoundedRead:
    """Closable iterator: also closed by response cleanup on early disconnect."""
    def __init__(self, stream: BinaryIO, length: int):
        self.stream, self.remaining = stream, length

    def __iter__(self):
        return self

    def __next__(self):
        if self.remaining <= 0:
            self.close()
            raise StopIteration
        chunk = self.stream.read(min(self.remaining, CHUNK_SIZE))
        if not chunk:
            self.close()
            raise StopIteration
        self.remaining -= len(chunk)
        return chunk

    def close(self):
        self.stream.close()


class LocalStorageService(StorageService):
    def __init__(self, base_path: Path) -> None:
        self.base_path = base_path.resolve()

    def ensure_storage_directory(self) -> None:
        self.base_path.mkdir(parents=True, exist_ok=True)

    def is_ready(self) -> bool:
        return self.base_path.is_dir() and os.access(
            self.base_path, os.R_OK | os.W_OK
        )

    def _safe_path(self, storage_key: str) -> Path:
        candidate = (self.base_path / storage_key).resolve()
        if candidate == self.base_path or self.base_path not in candidate.parents:
            raise ValueError("Invalid storage key")
        return candidate

    def stage(self, file_data: BinaryIO, max_bytes: int) -> StagedFile:
        self.ensure_storage_directory()
        storage_key = f".staging/{uuid4().hex}.upload"
        destination = self._safe_path(storage_key)
        destination.parent.mkdir(parents=True, exist_ok=True)
        size = 0
        try:
            with destination.open("xb") as output:
                while chunk := file_data.read(CHUNK_SIZE):
                    size += len(chunk)
                    if size > max_bytes:
                        raise FileTooLargeError
                    output.write(chunk)
        except FileTooLargeError:
            destination.unlink(missing_ok=True)
            raise
        except Exception as exc:
            destination.unlink(missing_ok=True)
            raise StorageOperationError("The upload could not be written to private storage") from exc
        return StagedFile(storage_key=storage_key, size=size)

    def open(self, storage_key: str) -> BinaryIO:
        try:
            return self._safe_path(storage_key).open("rb")
        except FileNotFoundError:
            raise
        except OSError as exc:
            raise StorageOperationError("The attachment could not be opened") from exc

    def promote(self, staged_key: str, destination_key: str) -> None:
        source = self._safe_path(staged_key)
        destination = self._safe_path(destination_key)
        try:
            destination.parent.mkdir(parents=True, exist_ok=True)
            source.replace(destination)
        except OSError as exc:
            raise StorageOperationError("The upload could not be finalized") from exc

    def quarantine(self, storage_key: str) -> str | None:
        source = self._safe_path(storage_key)
        if not source.exists():
            return None
        quarantined_key = f".trash/{uuid4().hex}.deleted"
        destination = self._safe_path(quarantined_key)
        try:
            destination.parent.mkdir(parents=True, exist_ok=True)
            source.replace(destination)
        except OSError as exc:
            raise StorageOperationError("The attachment could not be prepared for deletion") from exc
        return quarantined_key

    def restore(self, quarantined_key: str, destination_key: str) -> None:
        source = self._safe_path(quarantined_key)
        destination = self._safe_path(destination_key)
        try:
            destination.parent.mkdir(parents=True, exist_ok=True)
            source.replace(destination)
        except OSError as exc:
            raise StorageOperationError("The attachment could not be restored after a failed deletion") from exc

    def exists(self, storage_key: str) -> bool:
        return self._safe_path(storage_key).is_file()

    def delete(self, storage_key: str) -> None:
        path = self._safe_path(storage_key)
        try:
            path.unlink(missing_ok=True)
        except OSError as exc:
            raise StorageOperationError("The private file could not be removed") from exc
