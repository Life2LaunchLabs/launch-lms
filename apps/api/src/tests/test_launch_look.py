"""Launch look (DEV-351): new accounts and the signed-out pages wear Launch; accounts made before it keep their look;
the look picked follows the account; the six Launch banner colorways can be picked."""

import importlib.util
from pathlib import Path
from unittest.mock import patch

from src.db.portfolio_records import LayoutUpdate
from src.db.users import User
from src.services import portfolio as service, portfolio_display
from src.services.users.look import account_look, default_look
from src.tests.test_portfolio_records import _learner
from src.tests.test_portfolio import _session

MIGRATION = Path(__file__).resolve().parents[2] / "migrations" / "versions" / "b7c1d9e3f5a2_launch_look_keep_playful.py"


def _migration():
    spec = importlib.util.spec_from_file_location("launch_look_migration", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_a_new_account_wears_launch():
    with _session() as db:
        actor = _learner(db, published=True)
        assert default_look(db.get(User, actor.id)) == "launch"
        layout = service.get_public_shell(1, "maya", db)["layout"]
        assert layout["look"] is None and layout["look_default"] == "launch"


def test_an_account_made_before_launch_keeps_playful_and_its_pick():
    saved_look = _migration().saved_look
    # Nothing picked: Playful, what the app showed before.
    assert saved_look({}) == {"look": "playful", "accent": None}
    assert saved_look(None) == {"look": "playful", "accent": None}
    # A pick stays, with its accent; the old color looks were already Playful.
    assert saved_look({"layout": {"look": "gallery", "accent": "#E8642C"}}) == {"look": "gallery", "accent": "#e8642c"}
    assert saved_look({"layout": {"look": "midnight"}}) == {"look": "playful", "accent": "#5b2bd6"}
    with _session() as db:
        actor = _learner(db, published=True)
        user = db.get(User, actor.id)
        user.details = {"look": {"look": "playful", "accent": None}}
        db.add(user)
        db.commit()
        assert service.get_public_shell(1, "maya", db)["layout"]["look_default"] == "playful"


def test_the_look_picked_follows_the_account_to_every_device():
    with _session() as db:
        actor = _learner(db, published=True)
        with patch("src.services.users.look._drop_cached_session") as invalidate:
            layout = portfolio_display.update_layout(LayoutUpdate(look="volt", accent="#B8E62E"), actor, db)["layout"]
        assert layout["look"] == "volt" and layout["look_default"] == "volt"
        assert account_look(db.get(User, actor.id)) == {"look": "volt", "accent": "#b8e62e"}
        # The cached session carries the details, so it is dropped and the next page load has the new look.
        invalidate.assert_called_once_with(actor.id)
        # Saving something else leaves the account's look alone.
        with patch("src.services.users.look._drop_cached_session") as invalidate:
            portfolio_display.update_layout(LayoutUpdate(header="center"), actor, db)
        invalidate.assert_not_called()
        # The look is never stored in the portfolio's own layout twice.
        portfolio = service.get_or_create_portfolio(actor, db)
        assert "look_default" not in portfolio.theme_settings["layout"]


def test_launch_can_be_picked_and_its_banner_colorways_saved():
    with _session() as db:
        actor = _learner(db, published=True)
        with patch("src.services.users.look._drop_cached_session"):
            for banner in ("blue", "explore", "build", "care", "create", "sunrise"):
                layout = portfolio_display.update_layout(LayoutUpdate(look="launch", banner=banner), actor, db)["layout"]
                assert (layout["look"], layout["banner"]) == ("launch", banner)
        # A pattern picked before Launch still draws.
        assert portfolio_display.update_layout(LayoutUpdate(banner="stripes"), actor, db)["layout"]["banner"] == "stripes"


def test_one_persons_look_is_never_saved_on_another_account():
    with _session() as db:
        actor = _learner(db, published=True)
        other = User(id=2, username="leo", first_name="Leo", last_name="Diaz", email="leo@example.com", user_uuid="user_2")
        db.add(other)
        db.commit()
        with patch("src.services.users.look._drop_cached_session"):
            portfolio_display.update_layout(LayoutUpdate(look="arcade"), actor, db)
        assert account_look(db.get(User, 2)) is None and default_look(db.get(User, 2)) == "launch"
