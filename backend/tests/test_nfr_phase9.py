import httpx
import pytest

from app.core.exceptions import FileTooLargeError, StorageOperationError
from app.services.storage import CHUNK_SIZE, LocalStorageService
from app.scripts.benchmark_smoke import measure, validate_base_url


class GeneratedStream:
    def __init__(self, size):
        self.remaining = size
        self.read_sizes = []

    def read(self, size):
        assert 0 < size <= CHUNK_SIZE, "File handling must use bounded reads"
        self.read_sizes.append(size)
        amount = min(size, self.remaining)
        self.remaining -= amount
        return b"x" * amount


@pytest.mark.parametrize("extra", [-1, 0, 1])
def test_streamed_upload_boundary_and_cleanup(tmp_path, extra):
    storage = LocalStorageService(tmp_path / "private")
    source = GeneratedStream(CHUNK_SIZE * 2 + extra)
    if extra > 0:
        with pytest.raises(FileTooLargeError):
            storage.stage(source, CHUNK_SIZE * 2)
        assert not list(storage.base_path.rglob("*.upload"))
    else:
        staged = storage.stage(source, CHUNK_SIZE * 2)
        assert staged.size == CHUNK_SIZE * 2 + extra
        assert (storage.base_path / staged.storage_key).stat().st_size == staged.size
    assert len(source.read_sizes) >= 2


def test_stream_failure_cleans_partial_file(tmp_path):
    class BrokenStream(GeneratedStream):
        def read(self, size):
            if self.read_sizes:
                raise OSError("simulated input failure")
            return super().read(size)
    storage = LocalStorageService(tmp_path / "private")
    with pytest.raises(StorageOperationError):
        storage.stage(BrokenStream(CHUNK_SIZE * 3), CHUNK_SIZE * 4)
    assert not list(storage.base_path.rglob("*.upload"))


@pytest.mark.parametrize("url", ["https://production.example/api/v1", "http://user:secret@localhost/api/v1", "http://localhost/api/v1?token=secret", "file:///tmp", "http://localhost/api/v1#fragment"])
def test_benchmark_rejects_unsafe_targets(url):
    with pytest.raises(ValueError):
        validate_base_url(url)


def test_benchmark_reports_measured_read_only_operations():
    requests = []
    def respond(request):
        requests.append(request)
        return httpx.Response(200, json={})
    with httpx.Client(transport=httpx.MockTransport(respond)) as client:
        results = measure(client, "http://localhost/api/v1", 3)
    assert len(requests) == 12 and all(request.method == "GET" for request in requests)
    assert all(row["samples"] == 3 and row["min_ms"] >= 0 and row["max_ms"] >= row["min_ms"] for row in results)
