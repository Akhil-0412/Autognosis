"""Tiny key-value store for counters and short-lived caches.

Default: in-process memory. On serverless every instance has its own memory,
so limits are per instance: fine for development, a soft limit in production.
Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (the Vercel Marketplace
Upstash Redis integration; KV_REST_API_URL / KV_REST_API_TOKEN also work) and
every instance shares one counter set. No SDK: Upstash speaks plain REST.
If Upstash errors the call falls back to memory rather than failing the request.
"""

import json
import logging
import os
import threading
import time
import urllib.request
from typing import Optional

logger = logging.getLogger("autognosis.store")


class MemoryStore:
    def __init__(self) -> None:
        self._data: dict[str, tuple[str, float]] = {}
        self._lock = threading.Lock()

    def _live(self, key: str) -> Optional[str]:
        item = self._data.get(key)
        if item is None:
            return None
        if item[1] <= time.time():
            del self._data[key]
            return None
        return item[0]

    def get(self, key: str) -> Optional[str]:
        with self._lock:
            return self._live(key)

    def set(self, key: str, value: str, ttl: int) -> None:
        with self._lock:
            self._data[key] = (value, time.time() + ttl)

    def delete(self, key: str) -> None:
        with self._lock:
            self._data.pop(key, None)

    def set_nx(self, key: str, ttl: int) -> bool:
        """True if the key did not exist (and now does)."""
        with self._lock:
            if self._live(key) is not None:
                return False
            self._data[key] = ("1", time.time() + ttl)
            if len(self._data) > 20_000:  # bound memory on a long-lived process
                now = time.time()
                self._data = {k: v for k, v in self._data.items() if v[1] > now}
            return True

    def incr(self, key: str, ttl: int) -> int:
        with self._lock:
            now = time.time()
            if len(self._data) > 1000:  # cheap prune so counters do not pile up
                self._data = {k: v for k, v in self._data.items() if v[1] > now}
            current = self._live(key)
            if current is None:
                self._data[key] = ("1", time.time() + ttl)
                return 1
            value = int(current) + 1
            self._data[key] = (str(value), self._data[key][1])
            return value


class UpstashStore:
    def __init__(self, url: str, token: str) -> None:
        self._url = url.rstrip("/")
        self._token = token
        self._fallback = MemoryStore()
        self._down_until = 0.0

    def _cmd(self, *args):
        req = urllib.request.Request(
            self._url,
            data=json.dumps([str(a) for a in args]).encode(),
            headers={"Authorization": f"Bearer {self._token}", "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=2) as res:  # short: it sits on the request path
            return json.loads(res.read())["result"]

    def _try(self, remote, fallback):
        if time.time() < self._down_until:  # circuit open: do not wait on a dead Upstash
            return fallback()
        try:
            return remote()
        except Exception as exc:
            self._down_until = time.time() + 30
            logger.warning("upstash unavailable, using memory for 30s: %s", type(exc).__name__)
            return fallback()

    def get(self, key):
        return self._try(lambda: self._cmd("GET", key), lambda: self._fallback.get(key))

    def set(self, key, value, ttl):
        return self._try(lambda: self._cmd("SET", key, value, "EX", ttl), lambda: self._fallback.set(key, value, ttl))

    def delete(self, key):
        self._fallback.delete(key)
        return self._try(lambda: self._cmd("DEL", key), lambda: None)

    def set_nx(self, key, ttl):
        return self._try(
            lambda: self._cmd("SET", key, "1", "EX", ttl, "NX") == "OK",
            lambda: self._fallback.set_nx(key, ttl),
        )

    def incr(self, key, ttl):
        def remote():
            n = int(self._cmd("INCR", key))
            if n == 1:
                self._cmd("EXPIRE", key, ttl)
            return n

        return self._try(remote, lambda: self._fallback.incr(key, ttl))


def _make():
    url = os.getenv("UPSTASH_REDIS_REST_URL") or os.getenv("KV_REST_API_URL")
    token = os.getenv("UPSTASH_REDIS_REST_TOKEN") or os.getenv("KV_REST_API_TOKEN")
    if url and token:
        return UpstashStore(url, token)
    if os.getenv("VERCEL"):
        logger.warning("No Upstash configured on Vercel: quotas are per instance and reset on cold start.")
    return MemoryStore()


_store = None


def get_store():
    global _store
    if _store is None:
        _store = _make()
    return _store


def reset_store(store=None) -> None:
    """Tests only: swap or clear the process-wide store."""
    global _store
    _store = store
