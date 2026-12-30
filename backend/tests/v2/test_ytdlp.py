"""Tests for the v2 yt-dlp service.

Every network surface is stubbed: DNS via ``socket.getaddrinfo``, yt-dlp via a
fake ``YoutubeDL`` class, and thumbnails via ``urllib.request.urlopen``.
"""
from __future__ import annotations

import socket
from pathlib import Path

import pytest
import yt_dlp

from backend.app.models.schemas import DownloadRequest
from backend.app.services import ytdlp
from backend.tests.v2.fakes import make_settings

PUBLIC_IP = "93.184.216.34"


def _dns(ip: str = PUBLIC_IP):
    def resolve(host, port, *args, **kwargs):
        family = socket.AF_INET6 if ":" in ip else socket.AF_INET
        return [(family, socket.SOCK_STREAM, 6, "", (ip, port))]

    return resolve


@pytest.fixture
def settings(tmp_path, monkeypatch):
    monkeypatch.setattr(ytdlp.socket, "getaddrinfo", _dns())
    return make_settings(tmp_path)


class FakeYDL:
    """Capture options and return canned metadata."""

    instances: list[dict] = []

    def __init__(self, opts):
        self.opts = opts
        FakeYDL.instances.append(opts)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def extract_info(self, url, download=True):
        raise NotImplementedError


def _install_ydl(monkeypatch, factory):
    FakeYDL.instances = []

    class YDL(FakeYDL):
        def extract_info(self, url, download=True):
            return factory(self.opts, url, download)

    monkeypatch.setattr(ytdlp.yt_dlp, "YoutubeDL", YDL)
    return YDL


# ---------------------------------------------------------------------------
# URL validation
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "url",
    [
        "ftp://example.test/video",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "not a url",
        "https://",
        "https://user:pass@example.test/video",
        "https://@example.test/video",
    ],
)
def test_validate_media_url_rejects_bad_syntax(url, settings):
    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.validate_media_url(url, settings)

    assert excinfo.value.code == "invalid_url"


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1",
        "10.1.2.3",
        "172.16.0.9",
        "192.168.0.5",
        "169.254.169.254",
        "224.0.0.1",
        "0.0.0.0",
        "100.64.0.1",
        "::1",
        "fe80::1",
    ],
)
def test_validate_media_url_rejects_private_and_reserved_addresses(
    ip, tmp_path, monkeypatch
):
    monkeypatch.setattr(ytdlp.socket, "getaddrinfo", _dns(ip))
    settings = make_settings(tmp_path)

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.validate_media_url("https://media.example.test/v", settings)

    assert excinfo.value.code == "invalid_url"
    assert "private or reserved" in excinfo.value.message


def test_validate_media_url_accepts_public_addresses(settings):
    assert (
        ytdlp.validate_media_url("  https://media.example.test/v  ", settings)
        == "https://media.example.test/v"
    )


def test_validate_media_url_allows_private_only_when_enabled(tmp_path, monkeypatch):
    monkeypatch.setattr(ytdlp.socket, "getaddrinfo", _dns("127.0.0.1"))
    settings = make_settings(tmp_path, ALLOW_PRIVATE_URLS="true")

    assert (
        ytdlp.validate_media_url("http://localhost:8080/v", settings)
        == "http://localhost:8080/v"
    )


def test_validate_media_url_maps_dns_failure(tmp_path, monkeypatch):
    def failing(host, port, *args, **kwargs):
        raise socket.gaierror("name or service not known")

    monkeypatch.setattr(ytdlp.socket, "getaddrinfo", failing)
    settings = make_settings(tmp_path)

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.validate_media_url("https://missing.example.test/v", settings)

    assert excinfo.value.code == "invalid_url"
    assert "resolve" in excinfo.value.message


# ---------------------------------------------------------------------------
# info extraction / normalization
# ---------------------------------------------------------------------------


def test_get_info_normalises_video_metadata(settings, monkeypatch):
    info = {
        "_type": "video",
        "id": "dQw4w9WgXcQ",
        "title": "A clip",
        "extractor_key": "Youtube",
        "duration": 212,
        "uploader": "Someone",
        "webpage_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "thumbnail": "https://img.example.test/default.jpg",
        "thumbnails": [
            {"url": "https://img.example.test/small.jpg", "width": 120},
            {"url": "https://img.example.test/medium.jpg", "width": 320},
        ],
        "formats": [
            {"vcodec": "avc1", "height": 720, "acodec": "none"},
            {"vcodec": "none", "acodec": "opus"},
        ],
    }
    _install_ydl(monkeypatch, lambda opts, url, download: info)

    result = ytdlp.get_info("https://www.youtube.com/watch?v=dQw4w9WgXcQ", settings)

    assert result["type"] == "video"
    assert result["canonical_id"] == "youtube:dQw4w9WgXcQ"
    assert result["extractor_key"] == "youtube"
    assert result["title"] == "A clip"
    assert result["duration"] == 212
    assert result["thumbnail"] == "https://img.example.test/medium.jpg"
    assert result["formats"] == {
        "heights": [720],
        "has_720p": True,
        "has_audio": True,
    }

    opts = FakeYDL.instances[0]
    assert opts["skip_download"] is True
    assert opts["extract_flat"] == "in_playlist"
    assert opts["ignoreconfig"] is True
    assert opts["playlistend"] == settings.max_playlist_items
    assert opts["socket_timeout"] == 30


def test_get_info_truncates_and_annotates_playlist_entries(tmp_path, monkeypatch):
    monkeypatch.setattr(ytdlp.socket, "getaddrinfo", _dns())
    settings = make_settings(tmp_path, MAX_PLAYLIST_ITEMS="2")
    info = {
        "_type": "playlist",
        "id": "PL123",
        "title": "My playlist",
        "extractor_key": "Youtube",
        "playlist_count": 3,
        "entries": [
            {
                "id": "one",
                "title": "One",
                "url": "https://example.test/one",
                "uploader": "First channel",
                "duration": 10,
            },
            {
                "id": "two",
                "title": "Two",
                "url": "https://example.test/two",
                "channel": "Second channel",
            },
            {"id": "three", "title": "Three", "url": "https://example.test/three"},
        ],
    }
    _install_ydl(monkeypatch, lambda opts, url, download: info)

    result = ytdlp.get_info("https://example.test/playlist", settings)

    assert result["type"] == "playlist"
    assert result["canonical_id"] == "youtube:PL123"
    assert result["item_count"] == 2
    assert result["truncated"] is True
    assert [entry["id"] for entry in result["entries"]] == ["one", "two"]
    assert result["entries"][0]["canonical_id"] == "youtube:one"
    assert result["entries"][1]["url"] == "https://example.test/two"
    assert result["entries"][0]["channel"] == "First channel"
    assert result["entries"][1]["channel"] == "Second channel"
    assert FakeYDL.instances[0]["playlistend"] == 2


def test_get_info_maps_and_redacts_ytdlp_errors(settings, monkeypatch):
    _install_ydl(
        monkeypatch,
        lambda opts, url, download: (_ for _ in ()).throw(
            yt_dlp.utils.DownloadError(
                "HTTP Error 403: Forbidden https://user:secret@example.test/x?token=abc"
            )
        ),
    )

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.get_info("https://example.test/v", settings)

    message = excinfo.value.message
    assert excinfo.value.code == "info_failed"
    assert "403" in message
    assert "user:secret" not in message
    assert "token=abc" not in message


# ---------------------------------------------------------------------------
# music metadata
# ---------------------------------------------------------------------------


def test_music_metadata_prefers_track_artist_and_album():
    info = {
        "track": "  Song   Name ",
        "title": "Song Name (Official Video)",
        "artist": " Band - Topic ",
        "album": " Record ",
        "channel": "Band - Topic",
    }

    assert ytdlp.music_metadata(info) == {
        "title": "Song Name",
        "artist": "Band",
        "album": "Record",
    }


def test_music_metadata_artist_falls_back_through_creators():
    assert ytdlp.music_metadata(
        {"title": "Clip", "creator": "Creator", "uploader": "Uploader"}
    )["artist"] == "Creator"
    assert ytdlp.music_metadata(
        {"title": "Clip", "uploader": "Uploader", "channel": "Channel"}
    )["artist"] == "Uploader"
    assert ytdlp.music_metadata(
        {"title": "Clip", "channel": "Channel"}
    )["artist"] == "Channel"
    assert ytdlp.music_metadata(
        {"title": "Clip"}, fallback_artist=" Fallback   Artist "
    )["artist"] == "Fallback Artist"
    assert ytdlp.music_metadata({"title": "Clip"})["artist"] == ""


def test_music_metadata_cleans_topic_and_vevo_suffixes():
    assert ytdlp.music_metadata(
        {"artist": "Some Band - Topic"}
    )["artist"] == "Some Band"
    assert ytdlp.music_metadata(
        {"artist": "Some Band-Topic"}
    )["artist"] == "Some Band"
    assert ytdlp.music_metadata({"artist": "ArtistVEVO"})["artist"] == "Artist"
    # A bare "VEVO" is not a suffix with a remainder: keep it.
    assert ytdlp.music_metadata({"artist": "VEVO"})["artist"] == "VEVO"
    assert ytdlp.music_metadata({"artist": " - Topic "})["artist"] == ""


def test_music_metadata_empty_and_whitespace_values():
    assert ytdlp.music_metadata(
        {"track": "   ", "title": "  ", "artist": " ", "album": "\t"}
    ) == {"title": "download", "artist": "", "album": ""}


def test_music_metadata_album_falls_back_to_playlist_title():
    music = ytdlp.music_metadata(
        {"title": "Clip"}, fallback_album="  My   Playlist "
    )

    assert music["album"] == "My Playlist"
    # A real album always wins over the playlist fallback.
    assert ytdlp.music_metadata(
        {"title": "Clip", "album": "Real Album"},
        fallback_album="My Playlist",
    )["album"] == "Real Album"


def test_music_metadata_does_not_mutate_the_input():
    info = {
        "title": "Clip",
        "artist": "Band - Topic",
        "album": "Record",
        "channel": "Ignored",
    }

    result = ytdlp.music_metadata(
        info, fallback_artist="Fallback", fallback_album="Fallback album"
    )

    assert result == {"title": "Clip", "artist": "Band", "album": "Record"}
    assert info == {
        "title": "Clip",
        "artist": "Band - Topic",
        "album": "Record",
        "channel": "Ignored",
    }


def test_normalise_info_preserves_video_music_fields(settings):
    info = {
        "_type": "video",
        "id": "vid1",
        "title": "Song (Official Video)",
        "track": "Song",
        "artist": " Band ",
        "creator": "Creator",
        "album": " Record ",
        "uploader": "Uploader",
        "channel": "Channel",
    }

    out = ytdlp._normalise_info(info, settings)

    assert out["track"] == "Song"
    assert out["artist"] == "Band"
    assert out["creator"] == "Creator"
    assert out["album"] == "Record"
    assert out["uploader"] == "Uploader"
    # The existing contract still exposes the uploader as the channel.
    assert out["channel"] == "Uploader"


def test_normalise_info_playlist_entries_keep_music_fields(settings):
    info = {
        "_type": "playlist",
        "id": "PL1",
        "title": "List",
        "extractor_key": "Youtube",
        "playlist_count": 2,
        "entries": [
            {
                "id": "one",
                "title": "A",
                "url": "https://example.test/a",
                "track": "Song A",
                "artist": "Band A",
                "album": "Record A",
            },
            {"id": "two", "title": "B", "url": "https://example.test/b"},
        ],
    }

    out = ytdlp._normalise_info(info, settings)

    first, second = out["entries"]
    assert (first["track"], first["artist"], first["album"]) == (
        "Song A",
        "Band A",
        "Record A",
    )
    # Entries without the tags keep the previous shape.
    assert "track" not in second
    assert "artist" not in second
    assert "album" not in second


# ---------------------------------------------------------------------------
# formats, intent, progress
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "fmt,expected",
    [
        ("mp3", "bestaudio/best"),
        ("audio", "bestaudio/best"),
        ("2160p", "bestvideo[height<=2160]+bestaudio/best[height<=2160]/best"),
        ("1440p", "bestvideo[height<=1440]+bestaudio/best[height<=1440]/best"),
        ("1080p", "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best"),
        ("720p", "bestvideo[height<=720]+bestaudio/best[height<=720]/best"),
        ("540p", "bestvideo[height<=540]+bestaudio/best[height<=540]/best"),
        ("480p", "bestvideo[height<=480]+bestaudio/best[height<=480]/best"),
        ("360p", "bestvideo[height<=360]+bestaudio/best[height<=360]/best"),
        ("240p", "bestvideo[height<=240]+bestaudio/best[height<=240]/best"),
        ("144p", "bestvideo[height<=144]+bestaudio/best[height<=144]/best"),
        ("best", "bestvideo+bestaudio/best"),
    ],
)
def test_format_spec_mapping(fmt, expected):
    assert ytdlp.format_spec(fmt) == expected
    assert ytdlp._format_spec(fmt) == expected


@pytest.mark.parametrize(
    "fmt,expected",
    [
        ("max", "bestvideo+bestaudio/best"),
        (
            "normal",
            "bestvideo[height<=720]+bestaudio/best[height<=720]/"
            "bestvideo+bestaudio/best/best",
        ),
        (
            "min",
            "bestvideo[height<=480]+bestaudio/best[height<=480]/"
            "worstvideo+worstaudio/worst/bestvideo+bestaudio/best/best",
        ),
    ],
)
def test_quality_level_format_spec_mapping(fmt, expected):
    assert ytdlp.format_spec(fmt) == expected
    assert ytdlp._format_spec(fmt) == expected


def test_quality_level_chains_degrade_to_generic_and_best_candidates():
    normal = ytdlp.format_spec("normal").split("/")
    assert normal[0] == "bestvideo[height<=720]+bestaudio"
    assert normal[1] == "best[height<=720]"  # lower heights than 720p
    assert normal[2] == "bestvideo+bestaudio"  # any stream
    assert normal[-1] == "best"  # always a candidate

    minimum = ytdlp.format_spec("min").split("/")
    assert minimum[0] == "bestvideo[height<=480]+bestaudio"
    assert minimum[1] == "best[height<=480]"  # lower heights than 480p
    assert minimum[2] == "worstvideo+worstaudio"  # any (cheapest) stream
    assert minimum[3] == "worst"
    assert minimum[4] == "bestvideo+bestaudio"  # any stream, again
    assert minimum[-1] == "best"  # always a candidate

    assert ytdlp.format_spec("max").split("/") == ["bestvideo+bestaudio", "best"]


@pytest.mark.parametrize("fmt", ["4k", "1080", "audio ", "video", ""])
def test_format_spec_rejects_unknown_format(fmt):
    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.format_spec(fmt)

    assert excinfo.value.code == "invalid_format"


@pytest.mark.parametrize(
    "fmt",
    [
        "best",
        "min",
        "normal",
        "max",
        "2160p",
        "1440p",
        "1080p",
        "720p",
        "540p",
        "480p",
        "360p",
        "240p",
        "144p",
        "audio",
        "mp3",
    ],
)
def test_intent_encoding_round_trips_for_every_format(fmt):
    assert ytdlp.encode_intent(fmt, False) == fmt
    assert ytdlp.parse_intent(fmt) == (fmt, False)
    assert ytdlp.encode_intent(fmt, True) == f"{fmt}+subs"
    assert ytdlp.parse_intent(f"{fmt}+subs") == (fmt, True)


@pytest.mark.parametrize("fmt", ["min", "normal", "max"])
def test_quality_level_intents_round_trip(fmt):
    assert ytdlp.parse_intent(fmt) == (fmt, False)
    assert ytdlp.parse_intent(f"{fmt}+subs") == (fmt, True)
    assert ytdlp.encode_intent(fmt, False) == fmt
    assert ytdlp.encode_intent(fmt, True) == f"{fmt}+subs"


@pytest.mark.parametrize("fmt", ["min", "normal", "max"])
def test_download_request_accepts_quality_levels(fmt):
    request = DownloadRequest(url="https://example.test/v", format=fmt)

    assert request.format == fmt


@pytest.mark.parametrize("fmt", ["best", "720p", "audio", "mp3"])
def test_download_request_keeps_legacy_formats(fmt):
    request = DownloadRequest(url="https://example.test/v", format=fmt)

    assert request.format == fmt


def test_download_request_rejects_unknown_quality_level():
    with pytest.raises(ValueError):
        DownloadRequest(url="https://example.test/v", format="ultra")


def test_intent_parse_falls_back_to_best_for_unknown_selectors():
    assert ytdlp.parse_intent("nonsense") == ("best", False)
    assert ytdlp.parse_intent("4k") == ("best", False)
    assert ytdlp.parse_intent("nonsense+subs") == ("best", True)


def test_intent_encode_rejects_unknown_format():
    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.encode_intent("4k", False)

    assert excinfo.value.code == "invalid_format"


def _download_factory(progress: bool = False, cancelled: bool = False):
    def factory(opts, url, download):
        if progress:
            hook = opts["progress_hooks"][0]
            hook(
                {
                    "status": "downloading",
                    "downloaded_bytes": 512,
                    "total_bytes": 1024,
                    "speed": 2048.0,
                    "eta": 7,
                }
            )
            hook(
                {
                    "status": "finished",
                    "downloaded_bytes": 1024,
                    "total_bytes": 1024,
                }
            )
        path = Path(
            opts["outtmpl"].replace("%(id)s", "vid1").replace("%(ext)s", "mp4")
        )
        path.write_bytes(b"media-bytes")
        return {
            "id": "vid1",
            "title": "Clip",
            "ext": "mp4",
            "extractor_key": "Youtube",
            "thumbnail": "https://img.example.test/t.jpg",
            "requested_downloads": [{"filepath": str(path)}],
        }

    return factory


def test_download_video_reports_progress_and_returns_result(
    tmp_path, settings, monkeypatch
):
    _install_ydl(monkeypatch, _download_factory(progress=True))
    workdir = tmp_path / "work"
    seen: list[dict] = []

    result = ytdlp.download_video(
        "https://example.test/v",
        "720p",
        False,
        workdir,
        seen.append,
        lambda: False,
        settings,
    )

    assert result["id"] == "vid1"
    assert result["canonical_id"] == "youtube:vid1"
    assert result["filepath"] == str(workdir / "vid1.mp4")
    assert result["ext"] == "mp4"
    assert Path(result["filepath"]).read_bytes() == b"media-bytes"

    downloading, finished = seen
    assert downloading["status"] == "downloading"
    assert downloading["downloaded_bytes"] == 512
    assert downloading["total_bytes"] == 1024
    assert downloading["speed"] == 2048.0
    assert downloading["eta"] == 7
    assert downloading["percent"] == 50.0
    assert finished["status"] == "processing"
    assert finished["percent"] == 100.0

    opts = FakeYDL.instances[0]
    assert opts["noplaylist"] is True
    assert opts["ignoreconfig"] is True
    assert opts["max_filesize"] == settings.max_asset_bytes
    assert opts["socket_timeout"] == 30
    assert opts["format"] == ytdlp.format_spec("720p")
    assert opts["merge_output_format"] == "mp4"


def test_download_video_returns_cleaned_music_metadata(tmp_path, settings, monkeypatch):
    def factory(opts, url, download):
        path = Path(
            opts["outtmpl"].replace("%(id)s", "vid1").replace("%(ext)s", "m4a")
        )
        path.write_bytes(b"media-bytes")
        return {
            "id": "vid1",
            "title": "Song Name (Official Video)",
            "track": " Song  Name ",
            "artist": "Band - Topic",
            "album": "Record",
            "channel": "Band - Topic",
            "ext": "m4a",
            "extractor_key": "Youtube",
            "requested_downloads": [{"filepath": str(path)}],
        }

    _install_ydl(monkeypatch, factory)

    result = ytdlp.download_video(
        "https://example.test/v",
        "audio",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    assert result["title"] == "Song Name"
    assert result["artist"] == "Band"
    assert result["album"] == "Record"


def test_download_video_music_metadata_falls_back_to_channel(
    tmp_path, settings, monkeypatch
):
    def factory(opts, url, download):
        path = Path(
            opts["outtmpl"].replace("%(id)s", "vid1").replace("%(ext)s", "mp4")
        )
        path.write_bytes(b"media-bytes")
        return {
            "id": "vid1",
            "title": "Clip",
            "uploader": "Some Band - Topic",
            "ext": "mp4",
            "extractor_key": "Youtube",
            "requested_downloads": [{"filepath": str(path)}],
        }

    _install_ydl(monkeypatch, factory)

    result = ytdlp.download_video(
        "https://example.test/v",
        "best",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    assert result["title"] == "Clip"
    assert result["artist"] == "Some Band"
    assert result["album"] == ""


def test_download_video_mp3_uses_audio_extraction(tmp_path, settings, monkeypatch):
    _install_ydl(monkeypatch, _download_factory())

    ytdlp.download_video(
        "https://example.test/v",
        "mp3",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
        album="My album",
    )

    opts = FakeYDL.instances[0]
    assert opts["format"] == "bestaudio/best"
    assert opts["postprocessors"][0]["key"] == "FFmpegExtractAudio"
    assert opts["postprocessors"][0]["preferredquality"] == "320"
    assert opts["postprocessor_args"] == {
        "ffmpeg": ["-metadata", "album=My album"]
    }
    assert "merge_output_format" not in opts


def test_download_video_audio_keeps_native_stream(tmp_path, settings, monkeypatch):
    _install_ydl(monkeypatch, _download_factory())

    ytdlp.download_video(
        "https://example.test/v",
        "audio",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    opts = FakeYDL.instances[0]
    assert opts["format"] == "bestaudio/best"
    # No audio extraction and no forced container: keep the source stream.
    assert "postprocessors" not in opts
    assert "merge_output_format" not in opts


@pytest.mark.parametrize("fmt", ["audio", "mp3"])
def test_audio_profiles_ignore_subtitle_intent(
    fmt, tmp_path, settings, monkeypatch
):
    _install_ydl(monkeypatch, _download_factory())

    ytdlp.download_video(
        "https://example.test/v",
        fmt,
        True,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    opts = FakeYDL.instances[0]
    postprocessor_keys = [
        postprocessor["key"] for postprocessor in opts.get("postprocessors", [])
    ]
    assert "FFmpegEmbedSubtitle" not in postprocessor_keys
    assert "writesubtitles" not in opts
    assert "writeautomaticsub" not in opts
    assert "embedsubtitles" not in opts
    assert "subtitleslangs" not in opts


def test_download_video_embeds_subtitles(tmp_path, settings, monkeypatch):
    _install_ydl(monkeypatch, _download_factory())

    ytdlp.download_video(
        "https://example.test/v",
        "best",
        True,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    opts = FakeYDL.instances[0]
    assert opts["writesubtitles"] is True
    assert opts["embedsubtitles"] is True
    assert opts["subtitleslangs"] == ["en"]
    assert opts["postprocessors"][0]["key"] == "FFmpegEmbedSubtitle"


def test_download_video_progress_hook_aborts_on_cancel(tmp_path, settings, monkeypatch):
    _install_ydl(monkeypatch, _download_factory(progress=True))

    with pytest.raises(ytdlp.DownloadCancelled):
        ytdlp.download_video(
            "https://example.test/v",
            "best",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: True,
            settings,
        )


def test_download_video_maps_failures_and_redacts(tmp_path, settings, monkeypatch):
    _install_ydl(
        monkeypatch,
        lambda opts, url, download: (_ for _ in ()).throw(
            yt_dlp.utils.DownloadError(
                "connection refused for https://user:pass@example.test/v?api_key=xyz"
            )
        ),
    )

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.download_video(
            "https://example.test/v",
            "best",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: False,
            settings,
        )

    assert excinfo.value.code == "download_failed"
    assert "Network error" in excinfo.value.message
    assert "user:pass" not in excinfo.value.message


def _unavailable_then_success(marker: str = "Requested format is not available"):
    """First yt-dlp attempt rejects the format; the second writes fake media."""
    attempts: list[str] = []

    def factory(opts, url, download):
        attempts.append(opts["format"])
        if len(attempts) == 1:
            raise yt_dlp.utils.DownloadError(marker)
        opts["progress_hooks"][0](
            {
                "status": "downloading",
                "downloaded_bytes": 512,
                "total_bytes": 1024,
            }
        )
        path = Path(
            opts["outtmpl"].replace("%(id)s", "vid1").replace("%(ext)s", "mp4")
        )
        path.write_bytes(b"media-bytes")
        return {
            "id": "vid1",
            "title": "Clip",
            "ext": "mp4",
            "extractor_key": "Youtube",
            "requested_downloads": [{"filepath": str(path)}],
        }

    return factory, attempts


def test_download_video_retries_with_best_when_format_is_unavailable(
    tmp_path, settings, monkeypatch
):
    factory, attempts = _unavailable_then_success()
    _install_ydl(monkeypatch, factory)
    seen: list[dict] = []

    result = ytdlp.download_video(
        "https://example.test/v",
        "min",
        True,  # subtitle intent must survive the retry
        tmp_path / "work",
        seen.append,
        lambda: False,
        settings,
    )

    assert attempts == [ytdlp.format_spec("min"), "best"]
    assert len(FakeYDL.instances) == 2
    first, retry = FakeYDL.instances
    assert first["format"] == ytdlp.format_spec("min")
    assert retry["format"] == "best"
    # Every other option is preserved, including postprocessors and hooks.
    assert retry["writesubtitles"] is True
    assert retry["embedsubtitles"] is True
    assert retry["merge_output_format"] == "mp4"
    assert [pp["key"] for pp in retry["postprocessors"]] == [
        "FFmpegEmbedSubtitle"
    ]
    assert retry["progress_hooks"] == first["progress_hooks"]
    # The retry attempt reports progress and produces the real file.
    assert [payload["status"] for payload in seen] == ["downloading"]
    assert result["filepath"] == str(tmp_path / "work" / "vid1.mp4")
    assert Path(result["filepath"]).read_bytes() == b"media-bytes"


@pytest.mark.parametrize("marker", ["no video formats found", "only images are available"])
def test_download_video_retries_on_every_unavailable_format_marker(
    marker, tmp_path, settings, monkeypatch
):
    factory, attempts = _unavailable_then_success(marker)
    _install_ydl(monkeypatch, factory)

    ytdlp.download_video(
        "https://example.test/v",
        "normal",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    assert attempts == [ytdlp.format_spec("normal"), "best"]
    assert len(FakeYDL.instances) == 2


def test_download_video_audio_retry_keeps_audio_fallback(
    tmp_path, settings, monkeypatch
):
    factory, attempts = _unavailable_then_success("no formats found")
    _install_ydl(monkeypatch, factory)

    result = ytdlp.download_video(
        "https://example.test/v",
        "audio",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    assert attempts == ["bestaudio/best", "bestaudio/best"]
    assert len(FakeYDL.instances) == 2
    assert FakeYDL.instances[1]["format"] == "bestaudio/best"
    assert result["id"] == "vid1"


def test_download_video_retry_is_cancelled_before_the_second_attempt(
    tmp_path, settings, monkeypatch
):
    state = {"cancel": False}

    def factory(opts, url, download):
        state["cancel"] = True
        raise yt_dlp.utils.DownloadError("Requested format is not available")

    _install_ydl(monkeypatch, factory)

    with pytest.raises(ytdlp.DownloadCancelled):
        ytdlp.download_video(
            "https://example.test/v",
            "max",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: state["cancel"],
            settings,
        )

    assert len(FakeYDL.instances) == 1


def test_download_video_does_not_retry_unrelated_errors(
    tmp_path, settings, monkeypatch
):
    _install_ydl(
        monkeypatch,
        lambda opts, url, download: (_ for _ in ()).throw(
            yt_dlp.utils.DownloadError("Video unavailable")
        ),
    )

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.download_video(
            "https://example.test/v",
            "min",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: False,
            settings,
        )

    assert len(FakeYDL.instances) == 1
    assert excinfo.value.code == "download_failed"
    assert "unavailable" in excinfo.value.message.lower()


def test_download_video_failed_retry_is_redacted(tmp_path, settings, monkeypatch):
    _install_ydl(
        monkeypatch,
        lambda opts, url, download: (_ for _ in ()).throw(
            yt_dlp.utils.DownloadError(
                "Requested format is not available for "
                "https://user:pass@example.test/v?token=abc"
            )
        ),
    )

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.download_video(
            "https://example.test/v",
            "normal",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: False,
            settings,
        )

    assert len(FakeYDL.instances) == 2
    assert excinfo.value.code == "download_failed"
    assert "user:pass" not in excinfo.value.message
    assert "token=abc" not in excinfo.value.message


# ---------------------------------------------------------------------------
# mp3 native-audio fallback (music must never fail the user)
# ---------------------------------------------------------------------------


def _native_audio_success(ext: str = "webm"):
    """Second attempt writes the untouched source stream and reports it."""

    def factory(opts, url, download):
        path = Path(
            opts["outtmpl"].replace("%(id)s", "vid1").replace("%(ext)s", ext)
        )
        path.write_bytes(b"native-audio")
        opts["progress_hooks"][0](
            {
                "status": "downloading",
                "downloaded_bytes": 10,
                "total_bytes": 20,
            }
        )
        return {
            "id": "vid1",
            "title": "Track",
            "ext": ext,
            "extractor_key": "Youtube",
            "thumbnail": "https://img.example.test/t.jpg",
            "requested_downloads": [{"filepath": str(path)}],
        }

    return factory


def _fail_then_succeed(failure: Exception):
    """Raise ``failure`` on the first yt-dlp run, then deliver native audio."""
    attempts: list[dict] = []
    native = _native_audio_success()

    def factory(opts, url, download):
        attempts.append(opts)
        if len(attempts) == 1:
            raise failure
        return native(opts, url, download)

    return factory, attempts


@pytest.mark.parametrize(
    "ext",
    ["webm", "m4a", "opus"],
)
def test_download_video_mp3_falls_back_to_native_audio_on_postprocessing_error(
    ext, tmp_path, settings, monkeypatch
):
    attempts: list[dict] = []
    native = _native_audio_success(ext)

    def factory(opts, url, download):
        attempts.append(opts)
        if len(attempts) == 1:
            raise yt_dlp.utils.PostProcessingError("ffmpeg not found")
        return native(opts, url, download)

    _install_ydl(monkeypatch, factory)
    seen: list[dict] = []

    result = ytdlp.download_video(
        "https://example.test/v",
        "mp3",
        False,
        tmp_path / "work",
        seen.append,
        lambda: False,
        settings,
        album="My album",
    )

    # Two runs only: the failed MP3 conversion and the native retry.
    assert len(FakeYDL.instances) == 2
    first, retry = FakeYDL.instances
    assert len(attempts) == 2

    # The first attempt really was the MP3 profile.
    assert first["format"] == "bestaudio/best"
    assert [pp["key"] for pp in first["postprocessors"]] == ["FFmpegExtractAudio"]
    assert first["postprocessor_args"] == {"ffmpeg": ["-metadata", "album=My album"]}

    # The retry drops the extraction postprocessor and its MP3-only args.
    assert "postprocessors" not in retry
    assert "postprocessor_args" not in retry
    assert retry["format"] == "bestaudio/best"
    # Everything else survives: hooks, template, size cap, playlist guard.
    assert retry["progress_hooks"] == first["progress_hooks"]
    assert retry["outtmpl"] == first["outtmpl"]
    assert retry["max_filesize"] == settings.max_asset_bytes
    assert retry["noplaylist"] is True

    # The result reports the real native file and container, and progress from
    # the retry reached the callback.
    assert result["id"] == "vid1"
    assert result["filepath"] == str(tmp_path / "work" / f"vid1.{ext}")
    assert result["ext"] == ext
    assert Path(result["filepath"]).read_bytes() == b"native-audio"
    assert [payload["status"] for payload in seen] == ["downloading"]


@pytest.mark.parametrize(
    "message",
    [
        # The wording yt-dlp's YoutubeDL wrapper actually produces.
        "ERROR: Postprocessing: ffmpeg not found. Please install or provide "
        "the path using --ffmpeg-location",
        "ERROR: Postprocessing: ffprobe and ffmpeg not found. Please install "
        "or provide the path using --ffmpeg-location",
        "ERROR: Postprocessing: audio conversion failed: ffmpeg exited with "
        "code 1",
    ],
)
def test_download_video_mp3_falls_back_on_postprocessing_download_error(
    message, tmp_path, settings, monkeypatch
):
    factory, attempts = _fail_then_succeed(yt_dlp.utils.DownloadError(message))
    _install_ydl(monkeypatch, factory)

    result = ytdlp.download_video(
        "https://example.test/v",
        "mp3",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    assert len(attempts) == 2
    assert len(FakeYDL.instances) == 2
    retry = FakeYDL.instances[1]
    assert "postprocessors" not in retry
    assert "postprocessor_args" not in retry
    assert retry["format"] == "bestaudio/best"
    assert result["ext"] == "webm"
    assert Path(result["filepath"]).read_bytes() == b"native-audio"


def test_download_video_mp3_postprocessing_failure_is_redacted_when_unrecoverable(
    tmp_path, settings, monkeypatch
):
    def factory(opts, url, download):
        if len(FakeYDL.instances) == 1:
            raise yt_dlp.utils.PostProcessingError("ffmpeg not found")
        raise yt_dlp.utils.DownloadError(
            "connection refused for https://user:pass@example.test/v?api_key=xyz"
        )

    _install_ydl(monkeypatch, factory)

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.download_video(
            "https://example.test/v",
            "mp3",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: False,
            settings,
        )

    # No third attempt, no leaked credentials, friendly message.
    assert len(FakeYDL.instances) == 2
    assert excinfo.value.code == "download_failed"
    assert "user:pass" not in excinfo.value.message
    assert "api_key=xyz" not in excinfo.value.message
    assert "Network error" in excinfo.value.message


def test_download_video_mp3_native_fallback_failure_hides_raw_ffmpeg(
    tmp_path, settings, monkeypatch
):
    def factory(opts, url, download):
        raise yt_dlp.utils.PostProcessingError(
            "ffmpeg not found at /srv/secret/ffmpeg"
        )

    _install_ydl(monkeypatch, factory)

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.download_video(
            "https://example.test/v",
            "mp3",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: False,
            settings,
        )

    assert len(FakeYDL.instances) == 2
    assert excinfo.value.code == "download_failed"
    assert "FFmpeg" in excinfo.value.message
    assert "/srv/secret/ffmpeg" not in excinfo.value.message


def test_download_video_video_profile_postprocessing_error_still_fails(
    tmp_path, settings, monkeypatch
):
    """The native-audio fallback is music-only; video keeps the strict failure."""
    _install_ydl(
        monkeypatch,
        lambda opts, url, download: (_ for _ in ()).throw(
            yt_dlp.utils.PostProcessingError("ffmpeg not found")
        ),
    )

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.download_video(
            "https://example.test/v",
            "720p",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: False,
            settings,
        )

    assert len(FakeYDL.instances) == 1
    assert excinfo.value.code == "download_failed"
    assert "FFmpeg" in excinfo.value.message


def test_download_video_mp3_fallback_is_cancelled_before_the_retry(
    tmp_path, settings, monkeypatch
):
    state = {"cancel": False}

    def factory(opts, url, download):
        state["cancel"] = True
        raise yt_dlp.utils.PostProcessingError("ffmpeg not found")

    _install_ydl(monkeypatch, factory)

    with pytest.raises(ytdlp.DownloadCancelled):
        ytdlp.download_video(
            "https://example.test/v",
            "mp3",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: state["cancel"],
            settings,
        )

    assert len(FakeYDL.instances) == 1


def test_download_video_mp3_format_retry_then_postprocessing_fallback(
    tmp_path, settings, monkeypatch
):
    """The full bounded chain: format retry, then the native-audio fallback."""
    attempts: list[dict] = []
    native = _native_audio_success("webm")

    def factory(opts, url, download):
        attempts.append(opts)
        if len(attempts) == 1:
            raise yt_dlp.utils.DownloadError("Requested format is not available")
        if len(attempts) == 2:
            # The format retry still carries the MP3 extractor and fails on it.
            assert [pp["key"] for pp in opts["postprocessors"]] == [
                "FFmpegExtractAudio"
            ]
            raise yt_dlp.utils.PostProcessingError("ffmpeg not found")
        return native(opts, url, download)

    _install_ydl(monkeypatch, factory)

    result = ytdlp.download_video(
        "https://example.test/v",
        "mp3",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
    )

    assert len(attempts) == 3
    assert [opts["format"] for opts in attempts] == [
        "bestaudio/best",
        "bestaudio/best",
        "bestaudio/best",
    ]
    assert "postprocessors" not in attempts[2]
    assert "postprocessor_args" not in attempts[2]
    assert result["ext"] == "webm"


def test_download_video_mp3_fallback_embeds_no_cover_art_on_non_mp3(
    tmp_path, settings, monkeypatch
):
    factory, _ = _fail_then_succeed(
        yt_dlp.utils.PostProcessingError("ffmpeg not found")
    )
    _install_ydl(monkeypatch, factory)
    calls: list[tuple] = []

    def spy(path, cover, album):
        calls.append((Path(path), cover, album))
        return True

    monkeypatch.setattr(ytdlp, "_embed_cover_art", spy)
    cover = tmp_path / "cover.jpg"
    cover.write_bytes(b"jpeg")

    result = ytdlp.download_video(
        "https://example.test/v",
        "mp3",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
        album="My album",
        cover=cover,
    )

    assert result["ext"] == "webm"
    # ID3 artwork is meaningless for the native stream: the embed is skipped.
    assert calls == []


def test_download_video_mp3_success_embeds_cover_art_on_the_mp3(
    tmp_path, settings, monkeypatch
):
    def factory(opts, url, download):
        path = Path(
            opts["outtmpl"].replace("%(id)s", "vid1").replace("%(ext)s", "mp3")
        )
        path.write_bytes(b"mp3-bytes")
        return {
            "id": "vid1",
            "title": "Track",
            "ext": "mp3",
            "extractor_key": "Youtube",
            "requested_downloads": [{"filepath": str(path)}],
        }

    _install_ydl(monkeypatch, factory)
    calls: list[tuple] = []

    def spy(path, cover, album):
        calls.append((Path(path), cover, album))
        return True

    monkeypatch.setattr(ytdlp, "_embed_cover_art", spy)
    cover = tmp_path / "cover.jpg"
    cover.write_bytes(b"jpeg")

    result = ytdlp.download_video(
        "https://example.test/v",
        "mp3",
        False,
        tmp_path / "work",
        lambda payload: None,
        lambda: False,
        settings,
        album="My album",
        cover=cover,
    )

    assert result["ext"] == "mp3"
    assert calls == [(Path(result["filepath"]), cover, "My album")]


def test_native_audio_opts_strip_only_the_audio_extractor():
    opts = {
        "format": "bestaudio/best",
        "outtmpl": "/tmp/%(id)s.%(ext)s",
        "progress_hooks": ["hook"],
        "postprocessors": [
            {"key": "FFmpegExtractAudio", "preferredcodec": "mp3"},
            {"key": "SomeOtherPP"},
        ],
        "postprocessor_args": {"ffmpeg": ["-metadata", "album=X"]},
    }

    native = ytdlp._native_audio_opts(opts)

    assert native["format"] == "bestaudio/best"
    assert native["outtmpl"] == opts["outtmpl"]
    assert native["progress_hooks"] == opts["progress_hooks"]
    assert native["postprocessors"] == [{"key": "SomeOtherPP"}]
    assert "postprocessor_args" not in native
    # The original options are not mutated (the failed attempt keeps its chain).
    assert [pp["key"] for pp in opts["postprocessors"]] == [
        "FFmpegExtractAudio",
        "SomeOtherPP",
    ]
    assert opts["postprocessor_args"] == {"ffmpeg": ["-metadata", "album=X"]}


def test_is_postprocessing_failure_detection():
    assert ytdlp._is_postprocessing_failure(
        yt_dlp.utils.PostProcessingError("ffmpeg not found")
    )
    assert ytdlp._is_postprocessing_failure(
        yt_dlp.utils.DownloadError(
            "ERROR: Postprocessing: ffprobe and ffmpeg not found. Please install"
        )
    )
    # Unrelated download/format failures are not postprocessing failures.
    assert not ytdlp._is_postprocessing_failure(
        yt_dlp.utils.DownloadError("Requested format is not available")
    )
    assert not ytdlp._is_postprocessing_failure(
        yt_dlp.utils.DownloadError("Video unavailable")
    )


def test_download_video_without_output_file_fails(tmp_path, settings, monkeypatch):
    _install_ydl(
        monkeypatch,
        lambda opts, url, download: {
            "id": "vid1",
            "title": "Clip",
            "requested_downloads": [],
        },
    )

    with pytest.raises(ytdlp.DownloadError) as excinfo:
        ytdlp.download_video(
            "https://example.test/v",
            "best",
            False,
            tmp_path / "work",
            lambda payload: None,
            lambda: False,
            settings,
        )

    assert "no file" in excinfo.value.message


# ---------------------------------------------------------------------------
# thumbnails
# ---------------------------------------------------------------------------


class _Response:
    def __init__(self, data: bytes):
        self._data = data

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def read(self, amount=None):
        return self._data if amount is None else self._data[:amount]


def test_download_thumbnail_writes_file(tmp_path, settings, monkeypatch):
    captured = {}

    def fake_urlopen(request, timeout=None):
        captured["url"] = request.full_url
        captured["timeout"] = timeout
        captured["ua"] = request.get_header("User-agent")
        return _Response(b"jpeg-bytes")

    monkeypatch.setattr(ytdlp.urllib.request, "urlopen", fake_urlopen)
    dest = tmp_path / "thumbs" / "asset.jpg"

    assert (
        ytdlp.download_thumbnail("https://img.example.test/t.jpg", dest, settings)
        is True
    )

    assert dest.read_bytes() == b"jpeg-bytes"
    assert not dest.with_name(dest.name + ".part").exists()
    assert captured["url"] == "https://img.example.test/t.jpg"
    assert captured["timeout"] == ytdlp.THUMBNAIL_TIMEOUT_SECONDS
    assert "Mozilla" in captured["ua"]


def test_download_thumbnail_failure_cleans_partial_file(
    tmp_path, settings, monkeypatch
):
    def failing(request, timeout=None):
        raise OSError("network down")

    monkeypatch.setattr(ytdlp.urllib.request, "urlopen", failing)
    dest = tmp_path / "thumbs" / "asset.jpg"
    dest.parent.mkdir(parents=True)
    partial = dest.with_name(dest.name + ".part")
    partial.write_bytes(b"half")

    assert (
        ytdlp.download_thumbnail("https://img.example.test/t.jpg", dest, settings)
        is False
    )

    assert not dest.exists()
    assert not partial.exists()


def test_download_thumbnail_rejects_oversized_payload(tmp_path, monkeypatch):
    monkeypatch.setattr(ytdlp.socket, "getaddrinfo", _dns())
    settings = make_settings(tmp_path, MAX_ASSET_BYTES="4")

    monkeypatch.setattr(
        ytdlp.urllib.request,
        "urlopen",
        lambda request, timeout=None: _Response(b"12345"),
    )
    dest = tmp_path / "thumbs" / "asset.jpg"

    assert (
        ytdlp.download_thumbnail("https://img.example.test/t.jpg", dest, settings)
        is False
    )
    assert not dest.exists()


# ---------------------------------------------------------------------------
# redaction / friendly errors
# ---------------------------------------------------------------------------


def test_redact_sensitive_strips_userinfo_headers_and_query_secrets():
    raw = (
        "GET https://alice:hunter2@example.test/v?access_token=secret&x=1 "
        "Authorization: Bearer abc Cookie: sid=123"
    )

    redacted = ytdlp.redact_sensitive(raw)

    assert "hunter2" not in redacted
    assert "access_token=secret" not in redacted
    assert "Bearer abc" not in redacted
    assert "sid=123" not in redacted
    assert "example.test" in redacted


def test_friendly_error_network_and_unsupported():
    assert "Network error" in ytdlp.friendly_error(
        RuntimeError("getaddrinfo failed")
    )
    assert "Unsupported" in ytdlp.friendly_error(
        RuntimeError("Unsupported URL: foo")
    )


def test_is_transient_error_keeps_retrying_only_what_can_change():
    """#49: the automatic retry is only worth a second attempt sometimes."""
    # Worth another attempt: a blip, not a fact about the media.
    assert ytdlp.is_transient_error(
        ytdlp.friendly_error(RuntimeError("getaddrinfo failed"))
    )
    assert ytdlp.is_transient_error(
        ytdlp.friendly_error(RuntimeError("HTTP Error 429: Too Many Requests"))
    )
    assert ytdlp.is_transient_error("")

    # Not worth it: the same request fails the same way.
    assert not ytdlp.is_transient_error(
        ytdlp.friendly_error(RuntimeError("Unsupported URL: foo"))
    )
    assert not ytdlp.is_transient_error(
        ytdlp.friendly_error(RuntimeError("ERROR: Video unavailable"))
    )
    assert not ytdlp.is_transient_error(
        "Not enough disk space to complete the download. Free up space and try again."
    )
    assert not ytdlp.is_transient_error("Download produced no result.")
    assert not ytdlp.is_transient_error("Unsupported format.")

    # YouTube's bot wall raises the same yt-dlp text as an age gate, and it is
    # rate limiting that clears on its own: keep the retry.
    assert ytdlp.is_transient_error(
        "This video requires sign-in or age confirmation, which is not supported."
    )


def test_embed_cover_art_is_best_effort_without_files(tmp_path):
    assert ytdlp._embed_cover_art(tmp_path / "missing.mp3", tmp_path / "c.jpg") is False
