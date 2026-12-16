"""Zero-dependency guard for Python tool functions with named JSON arguments."""
import asyncio
import functools
import inspect
import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request


class WorkerZeroBlockedError(RuntimeError):
    """WorkerZero denied the call or returned no valid authorization."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class WorkerZero:
    def __init__(self, token, base_url="http://127.0.0.1:3000", timeout=300,
                 poll_interval=1, usage=None):
        if not all(math.isfinite(x) and x > 0 for x in (timeout, poll_interval)):
            raise ValueError("Expected positive finite timeouts")
        self.token, self.base_url = token, base_url.rstrip("/")
        self.timeout, self.poll_interval, self.usage = timeout, poll_interval, usage
        self._opener = urllib.request.build_opener(_NoRedirect())

    def _request(self, route, deadline, body=None):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise WorkerZeroBlockedError("APPROVAL_TIMEOUT")
        request = urllib.request.Request(
            self.base_url + route,
            data=json.dumps(body, allow_nan=False).encode() if body is not None else None,
            headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json"},
        )
        try:
            with self._opener.open(request, timeout=min(remaining, 15)) as response:
                return self._as_dict(json.load(response))
        except urllib.error.HTTPError as error:
            raise WorkerZeroBlockedError(f"HTTP_{error.code}") from error

    @staticmethod
    def _as_dict(value):
        if not isinstance(value, dict):
            raise WorkerZeroBlockedError("INVALID_SANITIZED_ARGUMENTS")
        return value

    def _authorize(self, name, args):
        deadline = time.monotonic() + self.timeout
        decision = self._request("/intercept", deadline, {
            "mode": "guard", "toolName": name, "toolArgs": args,
            "usage": self.usage() if self.usage else {},
        })
        outcome = decision.get("decision")
        if outcome == "ALLOW":
            return args
        if outcome == "REDACT":
            return self._as_dict(decision.get("sanitizedArgs"))
        approval_id = decision.get("approvalId")
        if outcome != "PENDING" or not isinstance(approval_id, str):
            raise WorkerZeroBlockedError(decision.get("reason", "INVALID_DECISION"))
        route = "/approvals/" + urllib.parse.quote(approval_id, safe="") + "/status"
        while True:
            status = self._request(route, deadline)
            if status.get("status") == "approved":
                return self._as_dict(status.get("sanitizedArgs"))
            if status.get("status") != "pending":
                raise WorkerZeroBlockedError(status.get("reason", "APPROVAL_REJECTED"))
            time.sleep(max(0, min(self.poll_interval, deadline - time.monotonic())))

    def guard(self, tool_name=None):
        def decorate(fn):
            signature = inspect.signature(fn)
            unsupported = {inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.VAR_POSITIONAL,
                           inspect.Parameter.VAR_KEYWORD}
            if any(p.kind in unsupported for p in signature.parameters.values()):
                raise TypeError("WorkerZero requires explicitly named parameters")

            def bind(args, kwargs):
                bound = signature.bind(*args, **kwargs)
                bound.apply_defaults()
                return dict(bound.arguments)

            if inspect.iscoroutinefunction(fn):
                @functools.wraps(fn)
                async def wrapped(*args, **kwargs):
                    clean = await asyncio.to_thread(self._authorize, tool_name or fn.__name__, bind(args, kwargs))
                    return await fn(**clean)
            else:
                @functools.wraps(fn)
                def wrapped(*args, **kwargs):
                    clean = self._authorize(tool_name or fn.__name__, bind(args, kwargs))
                    return fn(**clean)
            return wrapped
        return decorate
