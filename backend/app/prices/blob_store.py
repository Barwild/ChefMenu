"""Lightweight, fail-safe Vercel Blob JSON persistence using httpx (zero extra dependencies)."""
from __future__ import annotations

import json
import os
from typing import Any, Optional

import httpx

VERCEL_BLOB_API_BASE = "https://blob.vercel-storage.com"
VERCEL_BLOB_API_VERSION = "7"
DEFAULT_BLOB_TIMEOUT_SECONDS = 8.0


class VercelBlobStore:
    """Best-effort JSON store backed by Vercel Blob REST API.

    Activates automatically whenever ``BLOB_READ_WRITE_TOKEN`` is present in the
    environment (or passed explicitly to ``__init__``). Every network or parsing
    error is caught and converted into ``None`` so local dev and offline tests
    never fail.
    """

    def __init__(
        self,
        token: Optional[str] = None,
        base_url: str = VERCEL_BLOB_API_BASE,
        timeout_seconds: float = DEFAULT_BLOB_TIMEOUT_SECONDS,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self._explicit_token = token
        self.base_url = base_url.rstrip("/")
        self.timeout_seconds = max(1.0, float(timeout_seconds))
        self._injected_client = client

    @property
    def _token(self) -> str:
        if self._explicit_token is not None:
            return self._explicit_token.strip()
        return os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()

    @property
    def _s3_bucket(self) -> str:
        if self._explicit_token is not None:
            return ""
        return os.environ.get("CHEFMENU_S3_BUCKET", "").strip()

    @property
    def enabled(self) -> bool:
        return bool(self._token or self._s3_bucket)

    @staticmethod
    def _get_s3_client() -> Any:
        try:
            import boto3  # type: ignore

            return boto3.client("s3")
        except Exception:
            return None

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(4.0, self.timeout_seconds)),
            follow_redirects=True,
        )
        return client, True

    @staticmethod
    def _normalize_pathname(pathname: str) -> str:
        return pathname.strip().lstrip("/")

    def put_json(self, pathname: str, data: dict[str, Any]) -> Optional[str]:
        """Upload a JSON dict to Vercel Blob or AWS S3 at ``pathname`` and return its URL/URI, or None."""
        token = self._token
        s3_bucket = "" if token else self._s3_bucket
        if not token and not s3_bucket:
            return None

        clean_path = self._normalize_pathname(pathname)
        if not clean_path:
            return None

        try:
            body = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        except Exception:
            return None

        if s3_bucket:
            s3 = self._get_s3_client()
            if s3 is None:
                return None
            try:
                s3.put_object(
                    Bucket=s3_bucket,
                    Key=clean_path,
                    Body=body,
                    ContentType="application/json; charset=utf-8",
                )
                return f"s3://{s3_bucket}/{clean_path}"
            except Exception:
                return None

        url = f"{self.base_url}/{clean_path}"
        headers = {
            "Authorization": f"Bearer {token}",
            "x-api-version": VERCEL_BLOB_API_VERSION,
            "x-content-type": "application/json",
            "x-cache-control-max-age": "60",
            "x-add-random-suffix": "0",
            "x-allow-overwrite": "1",
            "Content-Type": "application/json",
        }

        client, owns_client = self._get_client()
        try:
            resp = client.put(url, content=body, headers=headers)
            if resp.status_code < 200 or resp.status_code >= 300:
                return None
            try:
                payload = resp.json()
                if isinstance(payload, dict):
                    blob_url = payload.get("url") or payload.get("downloadUrl")
                    if isinstance(blob_url, str) and blob_url:
                        return blob_url
            except ValueError:
                pass
            return url
        except Exception:
            return None
        finally:
            if owns_client:
                client.close()

    def get_json(self, pathname: str) -> Optional[dict[str, Any]]:
        """Lookup ``pathname`` in Vercel Blob or AWS S3 and return its parsed JSON dict, or None."""
        token = self._token
        s3_bucket = "" if token else self._s3_bucket
        if not token and not s3_bucket:
            return None

        clean_path = self._normalize_pathname(pathname)
        if not clean_path:
            return None

        if s3_bucket:
            s3 = self._get_s3_client()
            if s3 is None:
                return None
            try:
                resp = s3.get_object(Bucket=s3_bucket, Key=clean_path)
                raw = resp["Body"].read().decode("utf-8")
                payload = json.loads(raw)
                return payload if isinstance(payload, dict) else None
            except Exception:
                return None

        headers = {
            "Authorization": f"Bearer {token}",
            "x-api-version": VERCEL_BLOB_API_VERSION,
        }

        client, owns_client = self._get_client()
        try:
            list_resp = client.get(
                self.base_url,
                params={"prefix": clean_path, "limit": "10"},
                headers=headers,
            )
            if list_resp.status_code != 200:
                return None

            list_payload = list_resp.json()
            if not isinstance(list_payload, dict):
                return None

            blobs = list_payload.get("blobs")
            if not isinstance(blobs, list):
                return None

            matched_url: Optional[str] = None
            for entry in blobs:
                if not isinstance(entry, dict):
                    continue
                entry_path = self._normalize_pathname(str(entry.get("pathname") or ""))
                if entry_path == clean_path:
                    candidate = entry.get("url") or entry.get("downloadUrl")
                    if isinstance(candidate, str) and candidate:
                        matched_url = candidate
                        break

            if not matched_url:
                return None

            blob_resp = client.get(matched_url)
            if blob_resp.status_code != 200:
                return None

            parsed = blob_resp.json()
            if isinstance(parsed, dict):
                return parsed
            return None
        except Exception:
            return None
        finally:
            if owns_client:
                client.close()
