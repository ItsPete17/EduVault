import pytest

from app.core.enums import ResourceStatus
from app.models.download_history import DownloadHistory
from tests.test_download_history import context, upload, approve, download, api_request, auth


@pytest.mark.parametrize("status", [ResourceStatus.PENDING, ResourceStatus.REJECTED, ResourceStatus.ARCHIVED])
def test_download_snapshot_survives_private_metadata_and_search(context, status):
    file_id = upload(context)
    approve(context)
    assert download(context, file_id).status_code == 200
    updated = api_request("PATCH", f"/api/v1/resources/{context.resource.id}", json={"title": "Confidential Exam Draft"}, headers=auth(context.lecturer))
    assert updated.status_code == 200 and updated.json()["status"] == "pending"
    context.resource.status = status
    context.resource.category.name = "Private Category"
    context.resource.subject.name = "Private Subject"
    context.resource.subject.code = "PRIVATE"
    context.files.files[file_id].original_filename = "private-file.pdf"
    response = api_request("GET", "/api/v1/download-history", headers=auth(context.student))
    assert response.json()["total"] == 1
    item = response.json()["items"][0]
    assert not item["available"] and item["resource"] is None and item["file"] is None
    assert item["snapshot"]["resource_title"] == "Normalization Guide"
    assert item["snapshot"]["category_name"] == "Lecture Notes"
    assert item["snapshot"]["subject_name"] == "Database Systems"
    assert item["snapshot"]["original_filename"] == "guide.pdf"
    for term in ("Confidential Exam Draft", "Private Category", "Private Subject", "private-file.pdf"):
        assert term not in response.text
        result = api_request("GET", "/api/v1/download-history", params={"search": term}, headers=auth(context.student))
        assert result.json()["total"] == 0
    assert api_request("GET", "/api/v1/download-history", params={"search": "Normalization"}, headers=auth(context.student)).json()["total"] == 1
    approve(context)
    restored = api_request("GET", "/api/v1/download-history", headers=auth(context.student)).json()["items"][0]
    assert restored["available"] and restored["resource"]["id"] == context.resource.id
    assert restored["snapshot"] == item["snapshot"]


def test_legacy_event_remains_unknown_without_backfill(context):
    context.history.create(DownloadHistory(user_id=context.student.id, resource_id=context.resource.id))
    result = api_request("GET", "/api/v1/download-history", headers=auth(context.student)).json()
    assert result["total"] == 1
    assert result["items"][0]["snapshot"] is None
    assert result["items"][0]["resource"] is None
    assert api_request("GET", "/api/v1/download-history", params={"search": context.resource.title}, headers=auth(context.student)).json()["total"] == 0
