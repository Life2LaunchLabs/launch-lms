"""Counts of the Launch Ready plans, goals and badges to remove (C-9, DEV-349), or the removal itself.

    uv run python scripts/remove_launch_ready.py --dry-run   # counts only; changes nothing
    uv run python scripts/remove_launch_ready.py             # removes them (the migration does the same)

Reads LAUNCHLMS_DATABASE_URL like the app. Running it again removes nothing more.
"""

from __future__ import annotations

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="count what would be removed and change nothing")
    args = parser.parse_args()

    from sqlmodel import Session, create_engine

    from config.config import get_launchlms_config
    from src.services.goals.launch_ready_removal import remove_launch_ready

    engine = create_engine(get_launchlms_config().database_config.sql_connection_string)
    with Session(engine) as db:
        summary = remove_launch_ready(db, dry_run=args.dry_run)
        if args.dry_run:
            db.rollback()
        else:
            db.commit()
    print(json.dumps({"dry_run": args.dry_run, **summary}, indent=2))


if __name__ == "__main__":
    main()
