"""What went into one Coach reply, kept on the message (``hubconversationmessage.coach_trace``).

CO-11 records the playbooks that went in and any playbook searches. The sandbox (CO-10 R7, R8, R10)
adds the rest of what Coach saw and did: the agent and version that answered, the tools it called,
the face and why, and how long the reply took. Tokens and the model are already on the message.
"""

import time

from sqlmodel import Session


def _agent(db: Session) -> dict | None:
    from src.services.demo.providers import platform_read

    def read(control: Session) -> dict | None:
        from src.services.coach import agent_store
        from src.services.coach.sandbox import runtime_agent

        agent = runtime_agent(control)
        if agent is None:
            return None
        version = agent_store.current_version(control, agent)
        return {"agent_uuid": agent.agent_uuid, "name": agent.name, "version": version.number if version else None}

    return platform_read(db, read)


def finished(db: Session, trace: dict | None, suggested_actions: list[dict] | None, emote: str | None) -> dict | None:
    """The trace as stored: the matching record plus tools, face, timing and, in a sandbox, the agent."""
    if trace is None:
        return None
    trace = dict(trace)
    started = trace.pop("started", None)
    if started:
        trace["ms"] = int((time.time() - float(started)) * 1000)
    tools = [{"name": "search_playbooks", "call": {"query": item["query"]}, "result": item["results"]} for item in trace.get("searches") or []]
    for action in suggested_actions or []:
        tools.append({"name": "open_page", "call": {"label": action.get("label", "")}, "result": {"destination": action.get("destination") or action.get("href") or ""}})
    trace["tools"] = tools
    trace["face"] = {"emote": emote, "why": "Coach picked it for this reply" if emote else "The app's default face"}
    agent = _agent(db)
    if agent:
        trace["agent"] = agent
    return trace
