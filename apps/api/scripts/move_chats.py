#!/usr/bin/env python3
"""Count, per destination, where chats from before v0.12.0 go in the new threads (C-1, DEV-248).

A dry run by default: nothing changes. The move itself runs in migration m2c8t4h6r1v3; --apply runs it here
instead, in one transaction, for a rehearsal on a copy of the database.

    uv run python scripts/move_chats.py            # counts only
    uv run python scripts/move_chats.py --apply    # moves (on a copy first)
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from sqlalchemy import create_engine  # noqa: E402
from sqlmodel import Session  # noqa: E402

from src.services.connect import move_chats  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true", help="move the messages (default: count only)")
    args = parser.parse_args()
    url = os.environ.get("LAUNCHLMS_SQL_CONNECTION_STRING") or os.environ.get("LAUNCHLMS_DATABASE_URL")
    if not url:
        print("Set LAUNCHLMS_SQL_CONNECTION_STRING", file=sys.stderr)
        return 2
    with Session(create_engine(url, pool_pre_ping=True)) as session:
        counts = move_chats.run(session, apply=args.apply)
        if args.apply:
            session.commit()
        else:
            session.rollback()
    print(json.dumps({"applied": args.apply, "messages": counts, "total": sum(counts.values())}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
