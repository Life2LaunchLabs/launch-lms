import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.portfolio_records import (
    ContactWrite,
    CredentialWrite,
    DocumentWrite,
    HighlightsUpdate,
    IdentityUpdate,
    LayoutUpdate,
    ProgressSeen,
    QuoteAnswer,
    QuoteAsk,
    QuoteWrite,
    ResultWrite,
    ConnectRequestsUpdate,
    ResumeVersionWrite,
)
from src.db.users import PublicUser
from src.security.auth import get_current_user
from src.db.portfolio_people import PersonAccess, PersonLink
from src.services import interest_quiz, pathway_profiler, people_access, picture_sort, portfolio_quotes as quote_asks
from src.services import portfolio_held_imports as held_imports
from src.services import portfolio_display, portfolio_identity, portfolio_imports as imports, portfolio_records as records, portfolio_results as results

router = APIRouter()
User = Depends(get_current_user)
Db = Depends(get_db_session)


@router.patch("/me/identity")
async def api_update_identity(payload: IdentityUpdate, current_user: PublicUser = User, db_session: Session = Db):
    identity = portfolio_identity.update_identity(payload, current_user, db_session)
    # The session carries the name the app shows, so the next read must see the new one.
    from src.routers.users import _invalidate_session_cache
    _invalidate_session_cache(current_user.id)
    return identity


@router.put("/me/highlights")
async def api_update_highlights(payload: HighlightsUpdate, current_user: PublicUser = User, db_session: Session = Db):
    return portfolio_display.update_highlights(payload, current_user, db_session)


@router.put("/me/layout")
async def api_update_layout(payload: LayoutUpdate, current_user: PublicUser = User, db_session: Session = Db):
    return portfolio_display.update_layout(payload, current_user, db_session)


@router.put("/me/connect-requests")
async def api_update_connect_requests(payload: ConnectRequestsUpdate, current_user: PublicUser = User, db_session: Session = Db):
    """Let people who see your shared portfolio ask to connect (off until you turn it on)."""
    from src.services.connect import requests as connect_requests

    return connect_requests.set_taking_requests(db_session, current_user, payload.on)


@router.put("/me/progress")
async def api_mark_progress_seen(payload: ProgressSeen, current_user: PublicUser = User, db_session: Session = Db):
    return portfolio_display.mark_seen(payload, current_user, db_session)


@router.post("/me/credentials")
async def api_create_credential(payload: CredentialWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.create_credential(payload, current_user, db_session)


@router.patch("/me/credentials/{credential_uuid}")
async def api_update_credential(credential_uuid: str, payload: CredentialWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.update_credential(credential_uuid, payload, current_user, db_session)


@router.delete("/me/credentials/{credential_uuid}")
async def api_delete_credential(credential_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return records.delete_credential(credential_uuid, current_user, db_session)


@router.post("/me/contacts")
async def api_create_contact(payload: ContactWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.create_contact(payload, current_user, db_session)


@router.patch("/me/contacts/{contact_uuid}")
async def api_update_contact(contact_uuid: str, payload: ContactWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.update_contact(contact_uuid, payload, current_user, db_session)


@router.post("/me/contacts/account")
async def api_add_account(payload: PersonLink, current_user: PublicUser = User, db_session: Session = Db):
    """Add someone with an account to My people by username or email."""
    return people_access.add_account(payload, current_user, db_session)


@router.put("/me/contacts/{contact_uuid}/account")
async def api_link_account(contact_uuid: str, payload: PersonLink, current_user: PublicUser = User, db_session: Session = Db):
    return people_access.link(contact_uuid, payload, current_user, db_session)


@router.put("/me/contacts/{contact_uuid}/access")
async def api_set_access(contact_uuid: str, payload: PersonAccess, current_user: PublicUser = User, db_session: Session = Db):
    """The two switches: may they see and comment on the portfolio, and on the plans (budget included)."""
    return people_access.set_access(contact_uuid, payload, current_user, db_session)


@router.delete("/me/contacts/{contact_uuid}")
async def api_delete_contact(contact_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return records.delete_contact(contact_uuid, current_user, db_session)


@router.post("/me/quotes")
async def api_create_quote(payload: QuoteWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.create_quote(payload, current_user, db_session)


@router.post("/me/quotes/ask")
async def api_ask_for_quote(payload: QuoteAsk, current_user: PublicUser = User, db_session: Session = Db):
    return quote_asks.ask(payload, current_user, db_session)


@router.delete("/me/quotes/{quote_uuid}/ask")
async def api_take_back_ask(quote_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return quote_asks.take_back(quote_uuid, current_user, db_session)


# The link in a quote request: no account needed, the token is the permission.
@router.get("/quote-requests/{token}")
async def api_quote_request(token: str, db_session: Session = Db):
    return quote_asks.request_view(token, db_session)


@router.post("/quote-requests/{token}")
async def api_answer_quote_request(token: str, payload: QuoteAnswer, db_session: Session = Db):
    return quote_asks.answer(token, payload, db_session)


@router.patch("/me/quotes/{quote_uuid}")
async def api_update_quote(quote_uuid: str, payload: QuoteWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.update_quote(quote_uuid, payload, current_user, db_session)


@router.delete("/me/quotes/{quote_uuid}")
async def api_delete_quote(quote_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return records.delete_quote(quote_uuid, current_user, db_session)


@router.post("/me/resume-versions")
async def api_create_resume_version(payload: ResumeVersionWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.create_resume_version(payload, current_user, db_session)


@router.patch("/me/resume-versions/{version_uuid}")
async def api_update_resume_version(version_uuid: str, payload: ResumeVersionWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.update_resume_version(version_uuid, payload, current_user, db_session)


@router.delete("/me/resume-versions/{version_uuid}")
async def api_delete_resume_version(version_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return records.delete_resume_version(version_uuid, current_user, db_session)


@router.post("/me/documents")
async def api_create_document(payload: DocumentWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.create_document(payload, current_user, db_session)


@router.patch("/me/documents/{document_uuid}")
async def api_update_document(document_uuid: str, payload: DocumentWrite, current_user: PublicUser = User, db_session: Session = Db):
    return records.update_document(document_uuid, payload, current_user, db_session)


@router.delete("/me/documents/{document_uuid}")
async def api_delete_document(document_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return records.delete_document(document_uuid, current_user, db_session)


class QuizAnswers(BaseModel):
    answers: list[int]


@router.get("/me/interest-quiz")
async def api_interest_quiz(current_user: PublicUser = User, db_session: Session = Db):
    """The interest quiz, and the learner's last result with matching careers if they've taken it."""
    return interest_quiz.latest(current_user, db_session)


@router.post("/me/interest-quiz")
async def api_take_interest_quiz(payload: QuizAnswers, current_user: PublicUser = User, db_session: Session = Db):
    """Scores the 30 answers (0 to 4 each), saves the result to "What I'm like" and returns matching careers."""
    return interest_quiz.take(payload.answers, current_user, db_session)


class SortAnswers(BaseModel):
    answers: dict[str, int]


@router.get("/me/picture-sort")
async def api_picture_sort(current_user: PublicUser = User, db_session: Session = Db):
    """The picture sort's cards, and the learner's last result with matching careers if they've done it."""
    return picture_sort.latest(current_user, db_session)


@router.post("/me/picture-sort")
async def api_take_picture_sort(payload: SortAnswers, current_user: PublicUser = User, db_session: Session = Db):
    """Scores one answer per card (0 no, 1 not sure, 2 yes), saves the result to "What I'm like" and returns matching careers."""
    return picture_sort.take(payload.answers, current_user, db_session)


class ProfilerAnswers(BaseModel):
    answers: dict


class PlanningWorries(BaseModel):
    picked: list[str] = []
    other: str = ""


@router.get("/me/pathway-profiler")
async def api_pathway_profiler(current_user: PublicUser = User, db_session: Session = Db):
    """The pathway profiler in this learner's card order, and their Pathway result if they've taken it."""
    return pathway_profiler.latest(current_user, db_session)


@router.post("/me/pathway-profiler")
async def api_take_pathway_profiler(payload: ProfilerAnswers, current_user: PublicUser = User, db_session: Session = Db):
    """Scores the ratings, saves the Pathway result to "What I'm like" and the picked strengths to Strengths."""
    return pathway_profiler.take(payload.answers, current_user, db_session)


@router.post("/me/builtin/{key}/run")
async def api_start_builtin(key: str, current_user: PublicUser = User, db_session: Session = Db):
    """Start or resume the learner's run of a built-in activity (pathway_profiler, interest_quiz, picture_sort) from
    the portfolio: the same pages a plan's step plays. Finishing it saves the result, as taking it in a plan does."""
    from src.services.learning import builtin_activities

    return builtin_activities.start_standalone(db_session, current_user, key)


@router.get("/me/planning-worries")
async def api_planning_worries(current_user: PublicUser = User, db_session: Session = Db):
    """What the learner finds hard about planning: theirs alone (and Coach's), never shown to staff (PN-81)."""
    from src.db.users import User as UserRow

    return pathway_profiler.worries_of(db_session.get(UserRow, current_user.id))


@router.put("/me/planning-worries")
async def api_save_planning_worries(payload: PlanningWorries, current_user: PublicUser = User, db_session: Session = Db):
    return pathway_profiler.save_worries(payload.model_dump(), current_user, db_session)


@router.post("/me/results")
async def api_create_result(payload: ResultWrite, current_user: PublicUser = User, db_session: Session = Db):
    return results.create_result(payload, current_user, db_session)


@router.patch("/me/results/{result_uuid}")
async def api_update_result(result_uuid: str, payload: ResultWrite, current_user: PublicUser = User, db_session: Session = Db):
    return results.update_result(result_uuid, payload, current_user, db_session)


@router.delete("/me/results/{result_uuid}")
async def api_delete_result(result_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return results.delete_result(result_uuid, current_user, db_session)


@router.get("/me/imports")
async def api_list_imports(current_user: PublicUser = User, db_session: Session = Db):
    return imports.list_imports(current_user, db_session)


@router.get("/me/imports/waiting")
def api_waiting_imports(current_user: PublicUser = User, db_session: Session = Db):
    """CIS work staff sent that the learner can bring in (services/portfolio_held_imports.py)."""
    return held_imports.waiting_for_me(current_user, db_session)


@router.post("/me/imports/waiting/{held_uuid}")
async def api_bring_in_waiting(held_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return await held_imports.accept_mine(held_uuid, current_user, db_session)


@router.delete("/me/imports/waiting/{held_uuid}")
def api_decline_waiting(held_uuid: str, current_user: PublicUser = User, db_session: Session = Db):
    return held_imports.decline_mine(held_uuid, current_user, db_session)


@router.post("/me/imports/preview")
async def api_preview_import(source: str = Form(...), file: UploadFile = File(...), current_user: PublicUser = User, db_session: Session = Db):
    return await imports.preview_import(source, file, current_user, db_session)


@router.post("/me/imports")
async def api_run_import(source: str = Form(...), keys: str = Form("[]"), file: UploadFile = File(...), current_user: PublicUser = User, db_session: Session = Db):
    try:
        picked = [str(key) for key in json.loads(keys)]
    except (ValueError, TypeError) as error:
        raise HTTPException(status_code=422, detail="keys must be a JSON list") from error
    return await imports.run_import(source, file, picked, current_user, db_session)
