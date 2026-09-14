"""Reference-only ASGI driver. Never imported or launched by the Node runtime."""
import base64
import json
import sys

from fastapi.testclient import TestClient
from app.main import app


with TestClient(app, raise_server_exceptions=False) as client:
    print("EDUVAULT_REFERENCE_READY", flush=True)
    for line in sys.stdin:
        request = json.loads(line)
        response = client.request(
            request["method"], request["path"],
            headers=request.get("headers", {}),
            content=base64.b64decode(request["body"]) if "body" in request else None,
            follow_redirects=False,
        )
        print("EDUVAULT_REFERENCE_RESPONSE " + json.dumps({
            "status": response.status_code,
            "headers": dict(response.headers),
            "body": base64.b64encode(response.content).decode("ascii"),
        }), flush=True)
