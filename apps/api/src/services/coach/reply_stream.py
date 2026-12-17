"""Coach's reply as it's written (CO-12, DEV-375).

The streaming chat route attaches a sink for the turn. While one is attached, the chat providers' requests
(``provider_post``) ask the model to stream: the words reach the sink as they arrive, with the face and
follow-up tags held back (R3), a status line when a tool call starts (R2), and the whole answer rebuilt
into the same JSON the providers read today, so the finished reply is the same (R5). If the stream breaks,
the request is sent again without streaming and the reply arrives whole (R4). With no sink attached
nothing changes.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import AsyncIterator, Callable
from contextvars import ContextVar, Token

import httpx

from src.services.coach.emotes import _FOLLOW_UP_TAG, REPLY_EMOTES, split_reply_emote

logger = logging.getLogger(__name__)

Sink = Callable[[dict], None]
_sink: ContextVar[Sink | None] = ContextVar("coach_reply_sink", default=None)
# What the model's raw text shows the learner: the chat's tagged words, or the `reply` field of an activity turn's JSON.
_words: ContextVar[Callable[[], "TagFilter | ReplyField"] | None] = ContextVar("coach_reply_words", default=None)

# R2: what Coach is doing, by the tool it starts.
TOOL_STATUS = {
    "search_playbooks": "Checking playbooks…",
    "suggest_navigation": "Finding the right page…",
    "ask_learner": "Writing a few questions…",
    "ask_goal_question": "Writing a question…",
    "draft_goal": "Drafting your goal…",
    "propose_goal_stages": "Drafting stages…",
    "propose_goal_steps": "Drafting steps…",
    "propose_step_changes": "Drafting changes…",
    "propose_stage_changes": "Drafting changes…",
    "propose_goal_details": "Drafting changes…",
    "propose_edit_conclusion": "Wrapping up…",
}
SURFACE_STATUS = {"goal": "Reading your goal…", "group_goal": "Reading your group's goal…", "goals": "Reading your goals…", "unsupported": "Reading this page…"}
_KEPT_HEADERS = {"x-request-id", "request-id", "retry-after"}


class StreamBroke(RuntimeError):
    pass


def attach(sink: Sink) -> Token:
    return _sink.set(sink)


def streaming() -> bool:
    return _sink.get() is not None


def emit(event: dict) -> None:
    sink = _sink.get()
    if sink is not None:
        sink(event)


def status(text: str) -> None:
    emit({"type": "status", "text": text})


def tool_started(name: str) -> None:
    status(TOOL_STATUS.get(name, "Working on it…"))


def new_line() -> None:
    """DEV-380: a coach activity turn writes a line of its own; its words go into a new line in the thread."""
    emit({"type": "line"})


def json_reply() -> Token:
    """DEV-380: this context's model answers in JSON; only its ``reply`` field is shown as it's written."""
    return _words.set(ReplyField)


def reset_words(token: Token) -> None:
    _words.reset(token)


def _filter() -> "TagFilter | ReplyField":
    return (_words.get() or TagFilter)()


class TagFilter:
    """R3: the reply's visible words so far, never a face or follow-up tag, as events to send."""

    def __init__(self) -> None:
        self.sent: str | None = None  # None until the first words go out; the first send replaces what's shown
        self.face_done = False

    def feed(self, raw: str) -> list[dict]:
        events: list[dict] = []
        if not self.face_done:
            body, face = split_reply_emote(raw)
            if body != raw:  # the whole tag has arrived
                self.face_done = True
                if face in REPLY_EMOTES:
                    events.append({"type": "face", "face": face})
            else:
                start = raw.lstrip().lower()
                if not start or (("[face:".startswith(start) or start.startswith("[face:")) and "]" not in start and len(start) < 40):
                    return events  # could still be the face tag: hold it
                self.face_done = True
        body = split_reply_emote(raw)[0]
        last_line = body.rsplit("\n", 1)[-1]
        if last_line.lstrip().startswith("["):  # an unfinished line that may be a follow-up tag: hold it
            body = body[: len(body) - len(last_line)]
        self.sent, words = _emit_words(self.sent, _FOLLOW_UP_TAG.sub("", body).strip())
        return events + words


def _emit_words(sent: str | None, visible: str) -> tuple[str | None, list[dict]]:
    if sent is not None and visible.startswith(sent):
        return (visible, [{"type": "delta", "text": visible[len(sent):]}]) if len(visible) > len(sent) else (sent, [])
    return (visible, [{"type": "text", "text": visible}]) if visible else (sent, [])


_REPLY_START = re.compile(r'"reply"\s*:\s*"')
_FACE_FIELD = re.compile(r'"face"\s*:\s*"(\w+)"')


class ReplyField:
    """DEV-380 R1: the words of the JSON ``reply`` string written so far (escapes decoded, never a half escape), and
    the face once its field is whole. Nothing else of the JSON is ever shown."""

    def __init__(self) -> None:
        self.sent: str | None = None
        self.face_done = False

    @staticmethod
    def words(raw: str) -> str:
        start = _REPLY_START.search(raw)
        if not start:
            return ""
        index, end = start.end(), len(raw)
        while index < end:
            char = raw[index]
            if char == '"':
                break
            if char == "\\":
                size = 6 if raw[index + 1:index + 2] == "u" else 2
                if index + size > end:
                    break
                index += size
            else:
                index += 1
        try:
            return json.loads(f'"{raw[start.end():index]}"').lstrip()
        except ValueError:
            return ""

    def feed(self, raw: str) -> list[dict]:
        events: list[dict] = []
        if not self.face_done and (face := _FACE_FIELD.search(raw)):
            self.face_done = True
            if face.group(1) in REPLY_EMOTES:
                events.append({"type": "face", "face": face.group(1)})
        self.sent, words = _emit_words(self.sent, self.words(raw))
        return events + words


class _OpenAIStream:
    def __init__(self) -> None:
        self.raw, self.final = "", None

    def feed(self, event: dict) -> str | None:
        kind = event.get("type")
        if kind == "response.output_text.delta":
            self.raw += str(event.get("delta") or "")
            return self.raw
        if kind == "response.output_item.added" and (event.get("item") or {}).get("type") == "function_call":
            tool_started(str(event["item"].get("name") or ""))
        elif kind in {"response.completed", "response.incomplete"}:
            self.final = event.get("response")
        elif kind in {"response.failed", "error"}:
            raise StreamBroke(kind)
        return None


class _AnthropicStream:
    def __init__(self) -> None:
        self.raw, self.final, self.message, self.partial = "", None, None, {}

    def feed(self, event: dict) -> str | None:
        kind = event.get("type")
        if kind == "message_start":
            self.message = {**event["message"], "content": []}
        elif kind == "content_block_start":
            block = dict(event["content_block"])
            if block.get("type") == "tool_use":
                block["input"] = {}
                self.partial[event["index"]] = ""
                tool_started(str(block.get("name") or ""))
            self.message["content"].append(block)
        elif kind == "content_block_delta":
            block, delta = self.message["content"][event["index"]], event["delta"]
            if delta.get("type") == "text_delta":
                block["text"] = block.get("text", "") + delta["text"]
                self.raw += delta["text"]
                return self.raw
            if delta.get("type") == "input_json_delta":
                self.partial[event["index"]] += delta.get("partial_json", "")
            elif delta.get("type") == "thinking_delta":
                block["thinking"] = block.get("thinking", "") + delta.get("thinking", "")
            elif delta.get("type") == "signature_delta":
                block["signature"] = delta.get("signature", "")
        elif kind == "content_block_stop" and event["index"] in self.partial:
            self.message["content"][event["index"]]["input"] = json.loads(self.partial.pop(event["index"]) or "{}")
        elif kind == "message_delta":
            self.message.update({key: value for key, value in (event.get("delta") or {}).items() if key in {"stop_reason", "stop_sequence"}})
            self.message["usage"] = {**(self.message.get("usage") or {}), **(event.get("usage") or {})}
        elif kind == "message_stop":
            self.final = self.message
        elif kind == "error":
            raise StreamBroke(str((event.get("error") or {}).get("type") or "error"))
        return None


async def _events(response: httpx.Response) -> AsyncIterator[dict]:
    """Server-sent events, one JSON object each."""
    data: list[str] = []
    async for line in response.aiter_lines():
        if line.startswith("data:"):
            data.append(line[5:].strip())
        elif not line.strip() and data:
            payload, data = "\n".join(data), []
            if payload != "[DONE]":
                yield json.loads(payload)
    if data and "\n".join(data) != "[DONE]":
        yield json.loads("\n".join(data))


async def _streamed(client: httpx.AsyncClient, url: str, headers: dict | None, payload: dict) -> httpx.Response:
    reader = _AnthropicStream() if "anthropic.com" in url else _OpenAIStream()
    words = _filter()
    async with client.stream("POST", url, headers=headers, json={**payload, "stream": True}) as response:
        kept = {key: value for key, value in response.headers.items() if key.lower() in _KEPT_HEADERS}
        if response.status_code >= 400:  # the providers read the error as they do today
            return httpx.Response(response.status_code, content=await response.aread(), headers=kept, request=response.request)
        try:
            async for event in _events(response):
                raw = reader.feed(event)
                if raw is not None:
                    for item in words.feed(raw):
                        emit(item)
        except (KeyError, IndexError, TypeError, ValueError, httpx.HTTPError) as error:
            raise StreamBroke(type(error).__name__) from error
        if not isinstance(reader.final, dict):
            raise StreamBroke("no final answer")
        return httpx.Response(200, json=reader.final, headers=kept, request=response.request)


async def provider_post(client, url: str, headers: dict | None = None, json: dict | None = None) -> httpx.Response:  # noqa: A002
    """The chat providers' request: streamed while a sink is attached (R1), else exactly as before."""
    payload = json or {}
    if not streaming() or not isinstance(client, httpx.AsyncClient):
        return await client.post(url, headers=headers, json=payload)
    status("Thinking…")
    try:
        return await _streamed(client, url, headers, payload)
    except StreamBroke as error:  # R4: the reply still arrives, whole
        logger.warning("Coach reply stream broke (%s); asking again without streaming", error)
        status("Still thinking…")
        return await client.post(url, headers=headers, json=payload)


async def replay(text: str, pause: float | None = None) -> None:
    """Fixture replies (local checks only) arrive a few words at a time, as a model's would."""
    import asyncio
    import os

    pause = float(os.getenv("LAUNCHLMS_UI_TEST_STREAM_PAUSE", "0.03")) if pause is None else pause

    if not streaming():
        return
    words, raw = TagFilter(), ""  # fixture text is the reply's words, never JSON
    await asyncio.sleep(pause * 5)  # a model takes a moment before its first words
    for piece in re.findall(r"\S+\s*|\s+", text):
        raw += piece
        for item in words.feed(raw):
            emit(item)
        await asyncio.sleep(pause)
