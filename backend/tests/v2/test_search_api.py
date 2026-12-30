"""HTTP tests for GET /api/search (fake search service, fake DB)."""
from __future__ import annotations

from backend.app.api.routes import downloads as downloads_module
from backend.app.services import ytdlp
from backend.tests.v2.fakes import (
    FakeDatabase,
    app_client,
    auth_headers,
    make_settings,
    make_token,
    profile_row,
)

ITEM = {
    "video_id": "abc123",
    "canonical_id": "youtube:abc123",
    "title": "A song",
    "channel": "A channel",
    "duration_seconds": 322,
    "thumbnail_url": "https://i.ytimg.com/small.jpg",
    "webpage_url": "https://www.youtube.com/watch?v=abc123",
}


def _approved():
    return profile_row(email="alice@example.test", is_approved=True)


def _headers(profile):
    return auth_headers(make_token(profile["id"]))


def _client(tmp_path, monkeypatch, items=None, error=None, **settings_overrides):
    """Build a client whose search service is faked, plus the call log."""
    calls: list[tuple] = []

    def fake_search(query, settings, *, limit=None):
        calls.append((query, settings, limit))
        if error is not None:
            raise error
        return list(items or [])

    monkeypatch.setattr(downloads_module.search, "search", fake_search)
    settings = make_settings(tmp_path, **settings_overrides)
    return settings, calls


def test_search_requires_a_token(tmp_path, monkeypatch):
    settings, _ = _client(tmp_path, monkeypatch)

    with app_client(settings) as (app, client):
        response = client.get("/api/search?q=daft+punk")

    assert response.status_code == 401


def test_search_rejects_a_pending_user(tmp_path, monkeypatch):
    settings, calls = _client(tmp_path, monkeypatch)
    profile = profile_row(is_approved=False)
    db = FakeDatabase()
    db.queue_fetchrow(profile)

    with app_client(settings, db) as (app, client):
        response = client.get(
            "/api/search?q=daft+punk", headers=_headers(profile)
        )

    assert response.status_code == 403
    assert calls == []


def test_search_returns_normalised_items(tmp_path, monkeypatch):
    settings, calls = _client(tmp_path, monkeypatch, items=[ITEM])
    profile = _approved()
    db = FakeDatabase()
    db.queue_fetchrow(profile)

    with app_client(settings, db) as (app, client):
        response = client.get(
            "/api/search?q=%20Daft%20%20Punk%20", headers=_headers(profile)
        )

    assert response.status_code == 200
    body = response.json()
    assert body["query"] == "Daft Punk"
    assert body["items"] == [ITEM]
    # The service received the raw query and no explicit limit.
    assert calls[0][0] == " Daft  Punk "
    assert calls[0][2] is None


def test_search_passes_the_requested_limit_through(tmp_path, monkeypatch):
    settings, calls = _client(tmp_path, monkeypatch, items=[])
    profile = _approved()
    db = FakeDatabase()
    db.queue_fetchrow(profile)

    with app_client(settings, db) as (app, client):
        response = client.get(
            "/api/search?q=x&limit=5", headers=_headers(profile)
        )

    assert response.status_code == 200
    assert calls[0][2] == 5


def test_search_degrades_a_partial_item_over_http(tmp_path, monkeypatch):
    """Flat entries can lack fields; the schema must not turn them into 500s."""
    partial = {"video_id": "abc123", "webpage_url": "https://youtu.be/abc123"}
    settings, _ = _client(tmp_path, monkeypatch, items=[partial])
    profile = _approved()
    db = FakeDatabase()
    db.queue_fetchrow(profile)

    with app_client(settings, db) as (app, client):
        response = client.get("/api/search?q=x", headers=_headers(profile))

    assert response.status_code == 200
    (item,) = response.json()["items"]
    assert item["video_id"] == "abc123"
    assert item["title"] == ""
    assert item["duration_seconds"] is None
    assert item["thumbnail_url"] is None


def test_search_is_404_when_the_provider_is_off(tmp_path, monkeypatch):
    settings, calls = _client(
        tmp_path, monkeypatch, YOUTUBE_SEARCH_PROVIDER="none"
    )
    profile = _approved()
    db = FakeDatabase()
    db.queue_fetchrow(profile)

    # The real service raises SearchDisabled; the route maps it to 404.
    monkeypatch.undo()
    with app_client(settings, db) as (app, client):
        response = client.get("/api/search?q=x", headers=_headers(profile))

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "search_disabled"


def test_search_rejects_an_empty_query(tmp_path, monkeypatch):
    settings, _ = _client(
        tmp_path,
        monkeypatch,
        error=ytdlp.DownloadError("Enter something to search for.", code="invalid_query"),
    )
    profile = _approved()
    db = FakeDatabase()
    db.queue_fetchrow(profile)

    with app_client(settings, db) as (app, client):
        response = client.get("/api/search?q=+++", headers=_headers(profile))

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_query"


def test_search_maps_an_upstream_failure_to_502(tmp_path, monkeypatch):
    settings, _ = _client(
        tmp_path,
        monkeypatch,
        error=ytdlp.DownloadError("Could not search right now.", code="search_failed"),
    )
    profile = _approved()
    db = FakeDatabase()
    db.queue_fetchrow(profile)

    with app_client(settings, db) as (app, client):
        response = client.get("/api/search?q=x", headers=_headers(profile))

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "search_failed"
    assert response.json()["error"]["message"] == "Could not search right now."


def test_search_hides_one_users_results_from_another(tmp_path, monkeypatch):
    """The endpoint is per-user like every other: auth is required, always."""
    settings, calls = _client(tmp_path, monkeypatch, items=[ITEM])
    alice = _approved()
    db = FakeDatabase()
    # One auth lookup per request; the stranger's token matches no session.
    db.queue_fetchrow(alice, None)

    with app_client(settings, db) as (app, client):
        mine = client.get("/api/search?q=x", headers=_headers(alice))
        # A token for a different subject never reaches the service: the auth
        # lookup fails first and the response is 401/403, not someone's data.
        stranger = client.get(
            "/api/search?q=x", headers=_headers(profile_row(is_approved=True))
        )

    assert mine.status_code == 200
    assert stranger.status_code in (401, 403)
    assert len(calls) == 1
