from abc import ABC, abstractmethod
from pathlib import Path
from typing import BinaryIO


class StorageService(ABC):
    """Small boundary that lets local storage be replaced without changing API code."""

    @abstractmethod
    def save(self, file_data: BinaryIO, stored_filename: str) -> str:
        """Persist a file and return its private storage key."""

    @abstractmethod
    def delete(self, storage_key: str) -> None:
        """Delete a stored file if it exists."""


class LocalStorageService(StorageService):
    def __init__(self, base_path: Path) -> None:
        self.base_path = base_path.resolve()

    def ensure_storage_directory(self) -> None:
        self.base_path.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, storage_key: str) -> Path:
        candidate = (self.base_path / storage_key).resolve()
        if self.base_path not in candidate.parents:
            raise ValueError("Invalid storage key")
        return candidate

    def save(self, file_data: BinaryIO, stored_filename: str) -> str:
        self.ensure_storage_directory()
        destination = self._safe_path(stored_filename)
        with destination.open("wb") as output:
            while chunk := file_data.read(1024 * 1024):
                output.write(chunk)
        return stored_filename

    def delete(self, storage_key: str) -> None:
        path = self._safe_path(storage_key)
        if path.exists():
            path.unlink()

