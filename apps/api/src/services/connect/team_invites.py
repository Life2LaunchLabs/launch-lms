"""Inviting someone onto Your team by email (CN-50), with or without an account, and the email that goes with it.

An address with no account yet waits as a person in the learner's My people (a PortfolioContact with source
``team_invite`` and no linked account). When someone signs in with that address, the invitation becomes theirs
to accept like any other (CN-51). Every invitation, and every resend, emails the invited person.
"""

from __future__ import annotations

import html
import logging
from urllib.parse import urlencode
from uuid import uuid4

from sqlmodel import Session, col, select

from src.db.portfolio import Portfolio
from src.db.portfolio_people import PortfolioPerson
from src.db.portfolio_records import PortfolioContact
from src.db.user_emails import UserEmail
from src.db.users import User
from src.services.goals.sharing_roles import _stamp
from src.services.users import account_emails
from src.services.users.names import shown_name

logger = logging.getLogger(__name__)
SOURCE = "team_invite"
CONNECT = "/connect"


def _key(email: str) -> str:
    return account_emails.normalize(email)


def _waiting(db: Session, portfolio: Portfolio) -> list[PortfolioContact]:
    return list(db.exec(select(PortfolioContact).where(
        PortfolioContact.portfolio_id == portfolio.id, PortfolioContact.source == SOURCE, col(PortfolioContact.linked_user_id).is_(None),
    ).order_by(col(PortfolioContact.id))).all())


def waiting(db: Session, portfolio: Portfolio | None) -> list[dict]:
    """Addresses invited that have no account yet, shown with the people waiting to accept."""
    if not portfolio:
        return []
    return [{"user": {"id": None, "user_uuid": contact.contact_uuid, "name": contact.email, "username": None, "avatar_image": None},
             "label": "", "sees": "", "invited": contact.update_date or contact.creation_date, "email_only": True} for contact in _waiting(db, portfolio)]


def by_email(db: Session, learner: User, portfolio: Portfolio, email: str) -> PortfolioContact:
    """Invite an address with no account: keep it until they sign up, and email them now. Inviting again resends."""
    key = _key(email)
    contact = next((item for item in _waiting(db, portfolio) if _key(item.email) == key), None)
    now = _stamp()
    if contact:
        contact.update_date = now
    else:
        contact = PortfolioContact(contact_uuid=f"con_{uuid4().hex}", portfolio_id=int(portfolio.id), name=email.strip(), email=email.strip(),  # type: ignore[arg-type]
                                   source=SOURCE, creation_date=now, update_date=now)
    db.add(contact)
    db.commit()
    send(db, learner, contact.email, has_account=False)
    return contact


def resend(db: Session, learner: User, portfolio: Portfolio, contact_uuid: str) -> bool:
    contact = next((item for item in _waiting(db, portfolio) if item.contact_uuid == contact_uuid), None)
    if not contact:
        return False
    contact.update_date = _stamp()
    db.add(contact)
    db.commit()
    send(db, learner, contact.email, has_account=False)
    return True


def _emails(db: Session, user: User) -> set[str]:
    spare = db.exec(select(UserEmail.email_normalized).where(UserEmail.user_id == user.id)).all()
    return {_key(user.email or ""), *spare} - {""}


def claim(db: Session, user_id: int) -> None:
    """Invitations sent to this person's address before they had an account become theirs to answer (CN-51)."""
    from src.services.connect import team

    user = db.get(User, user_id)
    if not user:
        return
    mine = _emails(db, user)
    contacts = [item for item in db.exec(select(PortfolioContact).where(PortfolioContact.source == SOURCE, col(PortfolioContact.linked_user_id).is_(None))).all()
                if _key(item.email) in mine]
    for contact in contacts:
        portfolio = db.get(Portfolio, contact.portfolio_id)
        contact.linked_user_id, contact.name, contact.update_date = user_id, shown_name(user), _stamp()
        db.add(contact)
        if not portfolio or portfolio.user_id == user_id:
            continue
        exists = db.exec(select(PortfolioPerson).where(PortfolioPerson.portfolio_id == portfolio.id, PortfolioPerson.user_id == user_id)).first()
        if not exists:
            db.add(PortfolioPerson(portfolio_id=int(portfolio.id), user_id=user_id, role="viewer", portfolio=False, plans=False,  # type: ignore[arg-type]
                                   added_by_user_id=portfolio.user_id, status=team.INVITED, creation_date=contact.creation_date, update_date=contact.update_date))
    if contacts:
        db.commit()


def send(db: Session, learner: User, to: str, has_account: bool) -> bool:
    """Email the invited person; a failed delivery is logged, never raised, so the invitation still stands."""
    from src.services.email.utils import send_email
    from src.services.goals.invitation_emails import goes_by
    from src.services.oauth.config import frontend_url

    who = goes_by(learner) or "Someone on Life2Launch"
    link = f"{frontend_url()}{CONNECT}" if has_account else f"{frontend_url()}/signup?{urlencode({'email': to, 'next': CONNECT})}"
    name = html.escape(who)
    try:
        send_email(
            to=to,
            subject=f"{who} invited you onto their team",
            body=f"""
<html>
    <body>
        <p>Hi there,</p>
        <p><b>{name}</b> invited you onto their team on Life2Launch, to help with their plans. You'll see only what they choose to share.</p>
        <p><a href="{link}">See the invitation</a></p>
        {"" if has_account else "<p>New to Life2Launch? Sign up with this email address and the invitation will be waiting for you.</p>"}
    </body>
</html>
""",
        )
        return True
    except Exception:
        logger.exception("Failed to send a team invitation email")
        return False
