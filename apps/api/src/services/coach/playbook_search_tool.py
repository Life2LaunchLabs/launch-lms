"""The search_playbooks tool (CO-11 R6): Coach searches the On playbooks by meaning mid-reply.

The chat providers in hub_advisor make one request and read one answer. This client stands in for
their httpx client: it adds the tool to the request, and when the model calls it, runs the search,
sends the results back and asks again (at most ``MAX_SEARCHES`` times), then hands the provider the
last answer with every round's usage added up and any other tool calls kept. So the providers stay
as they are, and a model that never searches costs nothing extra.
"""

from __future__ import annotations

import copy
import json
from typing import Callable

import httpx

from src.services.coach.reply_stream import provider_post

TOOL_NAME = "search_playbooks"
MAX_SEARCHES = 2
DESCRIPTION = (
    "Search the coaching team's playbooks by meaning when the learner's question needs guidance you weren't given. "
    "Returns the closest playbooks with their text. Use it at most once or twice, then answer."
)
SCHEMA = {
    "type": "object",
    "properties": {"query": {"type": "string", "description": "What the learner needs, in a sentence."}},
    "required": ["query"],
    "additionalProperties": False,
}


def tool(provider: str) -> dict:
    if provider == "anthropic":
        return {"name": TOOL_NAME, "description": DESCRIPTION, "input_schema": SCHEMA}
    return {"type": "function", "name": TOOL_NAME, "description": DESCRIPTION, "parameters": SCHEMA, "strict": True}


def _results(search: Callable[[str], list[dict]], query: str) -> str:
    found = search(str(query or "")[:500])
    return json.dumps({"playbooks": [{"title": item["title"], "similarity": item["score"], "text": item["body"][:4000]} for item in found]})


def _forced(payload: dict) -> bool:
    choice = payload.get("tool_choice")
    return isinstance(choice, dict) and choice.get("type") in {"function", "tool"}


class PlaybookSearchClient:
    """Duck-types the one method the providers use (``post``)."""

    def __init__(self, search: Callable[[str], list[dict]], timeout: float = 30):
        self.search = search
        self.timeout = timeout

    async def post(self, url: str, headers: dict | None = None, json: dict | None = None) -> httpx.Response:  # noqa: A002  (httpx's name)
        payload = copy.deepcopy(json or {})
        anthropic = "anthropic.com" in url
        offered = bool(payload.get("tools")) and not _forced(payload)
        if offered:
            payload["tools"] = [*payload["tools"], tool("anthropic" if anthropic else "openai")]
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            usage_in = usage_out = 0
            kept: list[dict] = []  # other tool calls from earlier rounds
            for round_number in range(MAX_SEARCHES + 1):
                response = await provider_post(client, url, headers=headers, json=payload)  # streamed while a reply streams (CO-12)
                if response.status_code >= 400 or not offered:
                    return response
                data = response.json()
                usage = data.get("usage") or {}
                usage_in += int(usage.get("input_tokens") or 0)
                usage_out += int(usage.get("output_tokens") or 0)
                if anthropic:
                    blocks = data.get("content") or []
                    searches = [block for block in blocks if block.get("type") == "tool_use" and block.get("name") == TOOL_NAME]
                    if not searches or round_number == MAX_SEARCHES:
                        data["content"] = [*kept, *blocks]
                        break
                    others = [block for block in blocks if block.get("type") == "tool_use" and block.get("name") != TOOL_NAME]
                    kept += others
                    payload["messages"] = [*payload.get("messages", []), {"role": "assistant", "content": blocks}, {"role": "user", "content": [
                        *({"type": "tool_result", "tool_use_id": block["id"], "content": _results(self.search, (block.get("input") or {}).get("query"))} for block in searches),
                        *({"type": "tool_result", "tool_use_id": block["id"], "content": "Recorded."} for block in others),
                    ]}]
                else:
                    output = data.get("output") or []
                    searches = [item for item in output if item.get("type") == "function_call" and item.get("name") == TOOL_NAME]
                    if not searches or round_number == MAX_SEARCHES:
                        data["output"] = [*kept, *output]
                        break
                    others = [item for item in output if item.get("type") == "function_call" and item.get("name") != TOOL_NAME]
                    kept += others
                    calls = [item for item in output if item.get("type") == "function_call"]
                    payload["input"] = [*payload.get("input", []), *calls, *(
                        {"type": "function_call_output", "call_id": item.get("call_id"),
                         "output": _results(self.search, _arguments(item).get("query")) if item.get("name") == TOOL_NAME else "Recorded."}
                        for item in calls
                    )]
            data["usage"] = {**(data.get("usage") or {}), "input_tokens": usage_in, "output_tokens": usage_out}
            return httpx.Response(response.status_code, json=data, headers={key: value for key, value in response.headers.items()
                                                                            if key.lower() not in {"content-length", "content-encoding"}}, request=response.request)


def _arguments(item: dict) -> dict:
    try:
        value = json.loads(item.get("arguments") or "{}")
    except (TypeError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}
