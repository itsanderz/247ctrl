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
        timeout: Optional[float] = None,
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

    def _request(self, method: str, path: str, body: Any = None, raw_text: bool = False, extra_headers: Optional[Dict[str, str]] = None, *, default_timeout: float = 15.0) -> Any:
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
            timeout = self.timeout if self.timeout is not None else default_timeout
            with urllib.request.urlopen(req, timeout=timeout) as resp:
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

    def receiver_checks(self) -> Dict[str, Any]:
        return self._request("GET", "/api/receivers")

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

    def verify_receiver(self, output_id: str) -> Dict[str, Any]:
        return self._request("POST", "/api/verify", {"id": output_id})

    def retry_output(self, output_id: str) -> Dict[str, Any]:
        return self._request("POST", "/api/retry", {"id": output_id})

    def archive(self, command: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if command is not None:
            return self._request("POST", "/api/archive", command, default_timeout=86400)
        return self._request("GET", "/api/archive")

    def program(self, command: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if command is not None:
            return self._request("POST", "/api/program", command)
        return self._request("GET", "/api/program")

    def desk(self, command: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if command is not None:
            return self._request("POST", "/api/desk", command, default_timeout=86400)
        return self._request("GET", "/api/desk")

    def youtube(self, command: Dict[str, Any]) -> Dict[str, Any]:
        return self._request("POST", "/api/youtube", command, default_timeout=120)

    def chat(self, command: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if command is not None:
            return self._request("POST", "/api/chat", command, default_timeout=30)
        return self._request("GET", "/api/chat")

    def workflow(self) -> Dict[str, Any]:
        return self._request("GET", "/api/workflow")

    def preview_workflow(self, recipe: Dict[str, Any]) -> Dict[str, Any]:
        return self._request("POST", "/api/workflow", {"action": "preview", "recipe": recipe})

    def save_workflow(self, recipe: Dict[str, Any]) -> Dict[str, Any]:
        return self._request("POST", "/api/workflow", {"action": "save", "recipe": recipe})

    def arm_workflow(
        self,
        recipe: Dict[str, Any],
        *,
        review: Optional[str] = None,
        outputs: Optional[list[str]] = None,
        confirm: bool = False,
        authorized: bool = False,
        disclosed: bool = False,
    ) -> Dict[str, Any]:
        return self._request("POST", "/api/workflow", {
            "action": "arm", "recipe": recipe, "review": review or "", "outputs": outputs or [],
            "confirm": confirm, "authorized": authorized, "disclosed": disclosed,
        })

    def pause_workflow(self) -> Dict[str, Any]:
        return self._request("POST", "/api/workflow", {"action": "pause"})

    def browse_twitch_vods(self, login: str) -> Dict[str, Any]:
        return self._request("GET", "/api/twitch/vods?" + urllib.parse.urlencode({"login": login}))

    def import_twitch_vod(self, url: str, authorized: bool, air_date: str = "") -> Dict[str, Any]:
        return self._request("POST", "/api/twitch", {"url": url, "authorized": authorized, "airDate": air_date})

    def set_air_date(self, video_id: str, air_date: str) -> Dict[str, Any]:
        """An empty string removes the original broadcast date."""
        return self._request("POST", "/api/air-date", {"id": video_id, "airDate": air_date})

    def analyze_clip(self, video_id: str, noise_db: float = -42, min_duration: float = 15) -> Dict[str, Any]:
        """Allow a full ten-minute scan unless a client timeout was specified."""
        return self._request("POST", "/api/analyze", {"id": video_id, "noiseDb": noise_db, "minDuration": min_duration}, default_timeout=630)

    def preview_trim(self, video_id: str, start: float, end: float) -> Dict[str, Any]:
        return self._request("POST", "/api/trim", {"action": "preview", "id": video_id, "start": start, "end": end}, default_timeout=120)

    def save_trim(self, video_id: str, start: float, end: float, token: str) -> Dict[str, Any]:
        """Copy and verify the clip. After a timeout, check the library before retrying."""
        return self._request("POST", "/api/trim", {"action": "save", "id": video_id, "start": start, "end": end, "token": token}, default_timeout=3900)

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
