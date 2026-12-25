import store


def test_memory_store_prunes_expired_entries_on_incr(monkeypatch):
    s = store.MemoryStore()
    for i in range(1001):
        s.set(f"old{i}", "1", 1)
    now = store.time.time()
    monkeypatch.setattr(store.time, "time", lambda: now + 5)
    s.incr("new", 60)
    assert list(s._data) == ["new"]


def test_upstash_failure_opens_a_circuit_for_30_seconds(monkeypatch):
    s = store.UpstashStore("https://u.example", "t")
    calls = []

    def boom(*a):
        calls.append(a)
        raise OSError("down")

    monkeypatch.setattr(s, "_cmd", boom)
    assert s.incr("k", 60) == 1 and s.incr("k", 60) == 2
    assert len(calls) == 1  # second call skipped Upstash
    now = store.time.time()
    monkeypatch.setattr(store.time, "time", lambda: now + 31)
    s.incr("k", 60)
    assert len(calls) == 2
