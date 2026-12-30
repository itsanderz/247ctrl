"""247ctrl Zero-Dependency Python SDK (Python 3.9+ standard library only).

Works with localhost, Zero-Trust Paired Remote Bearer tokens, or HTTPS Basic Auth.
Example:
    from sdk.client import Client247
    client = Client247("http://127.0.0.1:3247")
    print(client.health())
"""

from __future__ import annotations

import base64
import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, Optional


class Client247:
    def __init__(
        self,
        base_url: str = "http://127.0.0.1:3247",
        bearer_token: str = "",
        basic_auth: str = "",
        timeout: float = 15.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.bearer_token = bearer_token
        self.basic_auth = basic_auth
        self.timeout = timeout

    def _headers(self, extra: Optional[Dict[str, str]] = None) -> Dict[str, str]:
        headers: Dict[str, str] = {}
        if self.bearer_token:
            headers["Authorization"] = f"Bearer {self.bearer_token}"
        elif self.basic_auth:
            tok = base64.b64encode(self.basic_auth.encode("utf-8")).decode("ascii")
            headers["Authorization"] = f"Basic {tok}"
        if extra:
            headers.update(extra)
        return headers

    def _request(self, method: str, path: str, body: Any = None, raw_text: bool = False, extra_headers: Optional[Dict[str, str]] = None) -> Any:
        data = None
        headers = self._headers(extra_headers)
        if method == "POST":
            headers["X-247"] = "1"
            if isinstance(body, (bytes, bytearray)):
                data = bytes(body)
            elif isinstance(body, str):
                data = body.encode("utf-8")
            else:
                headers.setdefault("Content-Type", "application/json")
                data = json.dumps(body or {}).encode("utf-8")
        req = urllib.request.Request(self.base_url + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                payload = resp.read().decode("utf-8")
                return payload if raw_text else json.loads(payload)
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"{method} {path} failed ({err.code}): {detail}") from err

    # Health & Diagnostics
    def health(self) -> Dict[str, Any]:
        return self._request("GET", "/api/health")

    def diagnostics(self) -> Dict[str, Any]:
        return self._request("GET", "/api/diagnostics")

    def crash_report(self) -> Dict[str, Any]:
        return self._request("GET", "/api/crash-report")

    def state(self) -> Dict[str, Any]:
        return self._request("GET", "/api/state")

    def guide(self) -> Dict[str, Any]:
        return self._request("GET", "/api/public/guide")

    def epg(self) -> Dict[str, Any]:
        return self._request("GET", "/api/public/epg")

    def epg_xml(self) -> str:
        return self._request("GET", "/epg.xml", raw_text=True)

    # Playout & Commerce
    def start_test(self, review: Optional[str] = None) -> Dict[str, Any]:
        body: Dict[str, Any] = {"test": True}
        if review:
            body["review"] = review
        return self._request("POST", "/api/start", body)

    def stop(self) -> Dict[str, Any]:
        return self._request("POST", "/api/stop", {})

    def update_settings(self, settings: Dict[str, Any]) -> Dict[str, Any]:
        return self._request("POST", "/api/settings", settings)

    def preview_affiliate(self, url: str, title: str = "", note: str = "", is_affiliate: bool = False) -> Dict[str, Any]:
        return self._request("POST", "/api/affiliate/preview", {"url": url, "title": title, "note": note, "isAffiliate": is_affiliate})

    def add_cue(self, cue: Dict[str, Any]) -> Dict[str, Any]:
        return self._request("POST", "/api/cues", cue)

    def pin_cue(self, cue_id: str, seconds: int = 120) -> Dict[str, Any]:
        return self._request("POST", "/api/cues/pin", {"cueId": cue_id, "seconds": seconds})

    def add_sponsor_slot(self, slot: Dict[str, Any]) -> Dict[str, Any]:
        return self._request("POST", "/api/sponsors/slot", slot)

    def trigger_sponsor(self, slot_id: Optional[str] = None) -> Dict[str, Any]:
        return self._request("POST", "/api/sponsors/trigger", {"slotId": slot_id} if slot_id else {})

    def brand_report_csv(self) -> str:
        return self._request("GET", "/api/sponsors/report.csv", raw_text=True)

    def upload_captions(self, video_id: str, content: str) -> Dict[str, Any]:
        return self._request(
            "POST",
            "/api/captions",
            body=content,
            extra_headers={"X-Video-Id": video_id, "Content-Type": "text/plain"},
        )

    def submit_feedback(self, message: str, kind: str = "Feedback", email: str = "") -> Dict[str, Any]:
        return self._request("POST", "/api/feedback", {"kind": kind, "message": message, "email": email})
