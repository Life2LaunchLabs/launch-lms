"""Getting started (/start): frameworks to track, plans to suggest for a role, and setting up the new space in one call."""

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.security.auth import get_authenticated_user, get_current_user
from src.services.coach import welcome
from src.services.coach.turn_stream import streamed_turn
from src.services.goals import coach_onboarding
from src.services.orgs import onboarding

router = APIRouter()


@router.get("/frameworks")
def api_frameworks(db: Session = Depends(get_db_session)):
    """Requirement frameworks in the library. No sign-in needed: it's shown before the account step."""
    return onboarding.frameworks(db)


@router.get("/suggested")
def api_suggested(role: str, framework: str | None = None, db: Session = Depends(get_db_session)):
    """Shared plans anyone may add, for this role, ranked by how much of ``framework`` they cover. No sign-in needed."""
    return onboarding.suggested(db, role, framework)


@router.post("/set-up")
async def api_set_up(request: Request, payload: onboarding.SetUpRequest, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """Make (or return) the person's space with the picks from /start."""
    return await onboarding.set_up(request, db, user, payload)


# Onboarding with Coach (GS-1): a new learner's first phase and starter plan ------------------------------

@router.get("/coach/choices")
def api_coach_choices():
    """What Coach offers at each onboarding question: the life phases and the goal choices for each."""
    return coach_onboarding.choices()


@router.post("/coach/preview")
def api_coach_preview(payload: coach_onboarding.OnboardingAnswers, db: Session = Depends(get_db_session),
                      user: PublicUser = Depends(get_authenticated_user)):
    """The phase and starter plan the answers lead to, before anything is saved."""
    return coach_onboarding.preview(db, payload)


@router.post("/coach/finish")
def api_coach_finish(payload: coach_onboarding.OnboardingAnswers, db: Session = Depends(get_db_session),
                     user: PublicUser = Depends(get_authenticated_user)):
    """Save the answers: the name they go by, their first phase and its starter plan. Only the learner, signed in."""
    if not isinstance(user, PublicUser):
        raise HTTPException(status_code=403, detail="Onboarding is for the learner themselves")
    return coach_onboarding.finish(db, user, payload)


# Welcome (GS-1 on the coach activity engine): the same chat, as one thread, outside any plan ------------------

def _learner(user) -> PublicUser:
    if not isinstance(user, PublicUser):
        raise HTTPException(status_code=403, detail="Welcome is for the learner themselves")
    return user


@router.get("/welcome")
def api_welcome(db: Session = Depends(get_db_session), user: PublicUser = Depends(get_authenticated_user)):
    """The learner's Welcome thread, and once it's finished, the first phase and plan it leads to."""
    return welcome.view(db, _learner(user))


@router.post("/welcome")
async def api_welcome_act(payload: welcome.WelcomeAction, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_authenticated_user)):
    """One thing the learner does in their Welcome thread."""
    return await welcome.act(db, _learner(user), payload)


@router.post("/welcome/stream")
async def api_welcome_act_stream(payload: welcome.WelcomeAction, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_authenticated_user)):
    """The same, with Coach's words as they're written (DEV-380)."""
    learner = _learner(user)
    return streamed_turn(lambda: welcome.act(db, learner, payload))


@router.post("/welcome/finish")
def api_welcome_finish(db: Session = Depends(get_db_session), user: PublicUser = Depends(get_authenticated_user)):
    """Make the first phase as the learner kept or changed it, with its starter plan. Runs once."""
    return welcome.finish(db, _learner(user))
