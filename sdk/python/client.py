"""Dependency-free synchronous client for gateway-owned executions."""
import json
import time
import uuid
import urllib.request
import urllib.error
import urllib.parse
from .workerzero import _NoRedirect

class WorkerZero:
    def __init__(self, url, token):
        self.url, self.token = url.rstrip("/"), token
        self._opener = urllib.request.build_opener(_NoRedirect())

    def _request(self, path, body=None, key=None):
        headers = {"Authorization": "Bearer " + self.token, "Content-Type": "application/json"}
        if key:
            headers["Idempotency-Key"] = key
        request = urllib.request.Request(self.url + path, data=None if body is None else json.dumps(body).encode(), headers=headers)
        try:
            response = self._opener.open(request, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            data = json.load(response)
            if response.status >= 400 and "id" not in data:
                raise RuntimeError(data.get("error", "WorkerZero request failed"))
            return data

    def execute(self, tool, arguments, key=None):
        return self._request("/v1/executions", {"tool": tool, "arguments": arguments}, key or str(uuid.uuid4()))

    def get(self, execution_id):
        return self._request("/v1/executions/" + urllib.parse.quote(execution_id, safe=""))

    def wait(self, execution_id, timeout=300):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            result = self.get(execution_id)
            if result["state"] not in ("pending", "running"):
                return result
            time.sleep(1)
        raise TimeoutError("Wait timed out; inspect the existing execution before retrying.")
