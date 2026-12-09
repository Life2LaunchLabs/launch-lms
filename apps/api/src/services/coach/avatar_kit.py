"""Reading a whole Coach face kit at once (DEV-352).

A kit is the art a designer hands over: one image per emote and style, named by the emote, e.g. ``light/idle.png``
and ``dark/idle.png``, as loose files, a folder or a .zip. Nothing needs renaming: the emote and the style are read
from the path. The Figma names for the faces (Neutral, Happy …) work too.

Styles: ``dark`` faces (a charcoal face) are for light backgrounds, ``light`` faces (a white face) for dark ones.
A file that names no style counts as ``dark``, so a set of one style keeps working as before.
"""

from __future__ import annotations

import io
import re
import zipfile

STYLES = ("dark", "light")
REQUIRED_EMOTES = ("idle", "talk", "thinking", "cheer", "oops")
OPTIONAL_EMOTES = ("hello", "curious", "proud")
EMOTES = REQUIRED_EMOTES + OPTIONAL_EMOTES
# The face names in the designer's file, as Henry mapped them (2026-12-09).
ALIASES = {"neutral": "idle", "happy": "talk", "intrigue": "thinking", "ecstatic": "cheer", "unsure": "oops",
           "cheery": "hello", "awe": "curious", "sassy": "proud"}
IMAGE_EXTENSIONS = ("png", "jpg", "jpeg", "webp")
MAX_FILES = 40
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_ZIP_BYTES = 40 * 1024 * 1024


def match_kit_file(path: str) -> tuple[str, str] | None:
    """The (style, emote) a kit file is for, read from its path, or None when it names no emote."""
    tokens = [token for token in re.split(r"[^a-z]+", path.lower()) if token]
    emote = next((ALIASES.get(token, token) for token in tokens if token in EMOTES or token in ALIASES), None)
    if not emote:
        return None
    style = "light" if "light" in tokens else "dark"
    return style, emote


def _skippable(path: str) -> bool:
    name = path.rsplit("/", 1)[-1]
    return not name or name.startswith(".") or "__MACOSX/" in path


def expand(files: list[tuple[str, bytes]]) -> tuple[list[tuple[str, bytes]], list[dict]]:
    """Loose files and the images inside any .zip, plus the ones left out and why. Zip entries are size-checked
    before they are read, so a small archive can't unpack into something huge."""
    out: list[tuple[str, bytes]] = []
    skipped: list[dict] = []
    for path, content in files:
        if not path.lower().endswith(".zip"):
            out.append((path, content))
            continue
        try:
            archive = zipfile.ZipFile(io.BytesIO(content))
        except zipfile.BadZipFile:
            skipped.append({"file": path, "reason": "That zip couldn't be opened"})
            continue
        total = 0
        for info in archive.infolist():
            if info.is_dir() or _skippable(info.filename):
                continue
            if info.filename.rsplit(".", 1)[-1].lower() not in IMAGE_EXTENSIONS:
                skipped.append({"file": info.filename, "reason": "Not a PNG, JPEG or WebP image"})
                continue
            total += info.file_size
            if info.file_size > MAX_FILE_BYTES or total > MAX_ZIP_BYTES:
                skipped.append({"file": info.filename, "reason": "Too large"})
                continue
            out.append((info.filename, archive.read(info)))
    if len(out) > MAX_FILES:
        skipped.extend({"file": path, "reason": f"A kit has at most {MAX_FILES} images"} for path, _ in out[MAX_FILES:])
        out = out[:MAX_FILES]
    return out, skipped


def sides(images: dict | None) -> dict[str, dict[str, str]]:
    """A set's images by style. Images saved before styles existed (keyed by the bare emote) are its dark side."""
    images = images or {}
    return {style: {emote: url for emote in EMOTES if (url := images.get(f"{style}/{emote}") or (images.get(emote) if style == "dark" else None))}
            for style in STYLES}


def missing_by_style(images: dict | None) -> dict[str, list[str]]:
    return {style: [emote for emote in REQUIRED_EMOTES if emote not in faces] for style, faces in sides(images).items()}
