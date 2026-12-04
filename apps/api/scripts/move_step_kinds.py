"""Counts per old step type for the move to one step kind (C-1, DEV-309), or the move itself.

    uv run python scripts/move_step_kinds.py --dry-run   # counts only; changes nothing
    uv run python scripts/move_step_kinds.py             # moves (the migration p7s1k3n9d2m4 does this on deploy)

Reads LAUNCHLMS_DATABASE_URL like the app.
"""

from __future__ import annotations

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="count what would move and change nothing")
    args = parser.parse_args()

    from sqlmodel import Session, create_engine

    from config.config import get_launchlms_config
    from src.services.goals.step_kinds import move_all

    engine = create_engine(get_launchlms_config().database_config.sql_connection_string)
    with Session(engine) as db:
        summary = move_all(db, dry_run=args.dry_run)
        if args.dry_run:
            db.rollback()
        else:
            db.commit()
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
