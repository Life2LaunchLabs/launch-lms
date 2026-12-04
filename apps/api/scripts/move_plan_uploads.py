"""Counts of handed-in step files to put in a folder per plan (C-3, DEV-311), or the move itself.

    uv run python scripts/move_plan_uploads.py --dry-run   # counts only; changes nothing
    uv run python scripts/move_plan_uploads.py             # moves them

Reads LAUNCHLMS_DATABASE_URL like the app. Running it again moves nothing more.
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
    from src.services.goals.plan_folders import move_handed_in

    engine = create_engine(get_launchlms_config().database_config.sql_connection_string)
    with Session(engine) as db:
        summary = move_handed_in(db, dry_run=args.dry_run)
        if args.dry_run:
            db.rollback()
        else:
            db.commit()
    print(json.dumps({"dry_run": args.dry_run, **summary}, indent=2))


if __name__ == "__main__":
    main()
