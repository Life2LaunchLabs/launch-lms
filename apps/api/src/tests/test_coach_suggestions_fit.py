"""DEV-324 (CO-4): Coach suggests a resource only when it fits what was asked."""

from __future__ import annotations

from src.services.hub_advisor import advisor_resources_for_request, relevant_advisor_resources


def _resource(uuid: str, title: str, kind: str = "article", description: str = "", tags: tuple[str, ...] = ()) -> dict:
    return {"resource_uuid": uuid, "title": title, "resource_type": kind, "description": description, "tags": [{"name": tag} for tag in tags], "external_url": f"https://example.org/{uuid}"}


CAREERS = [
    _resource("c1", "Insurance Appraisers, Auto Damage", "career", "Appraise automobile or other vehicle damage to determine repair costs for insurance claim settlement."),
    _resource("c2", "Rail Car Repairers", "career", "Diagnose, adjust, repair, or overhaul railroad rolling stock."),
    _resource("c3", "Tank Car, Truck, and Ship Loaders", "career", "Load and unload chemicals and bulk solids."),
    _resource("c4", "New Accounts Clerks", "career", "Interview persons desiring to open accounts in financial institutions. Learn about new services."),
    _resource("c5", "Gambling Change Persons and Booth Cashiers", "career", "Exchange coins for customers. Summer and seasonal work."),
    _resource("c6", "First-Line Supervisors of Correctional Officers", "career", "Directly supervise correctional officers."),
    _resource("c7", "Welders, Cutters, Solderers, and Brazers", "career", "Use hand-welding or flame-cutting equipment to weld metal parts.", ("welding",)),
]
ARTICLES = [
    _resource("a1", "How to compare car insurance quotes", description="What insurance costs for a first car and how to compare quotes.", tags=("money", "cars")),
    _resource("a2", "Fill out the FAFSA", description="Apply for federal student aid. Make a plan for college costs."),
    _resource("a3", "Five easy meals to cook at home", description="Learn to cook simple meals.", tags=("cooking",)),
]
EVERYTHING = CAREERS + ARTICLES


def _titles(query: str) -> list[str]:
    return [item["title"] for item in relevant_advisor_resources(query, EVERYTHING)]


def test_dev324_ask_coach_on_an_insurance_step_suggests_no_careers_matched_on_step_words():
    titles = _titles("Help me with “Look up what insurance costs” in my goal “Save for a car”.")
    assert not any(item["resource_type"] == "career" for item in relevant_advisor_resources("Help me with “Look up what insurance costs” in my goal “Save for a car”.", EVERYTHING))
    assert titles == ["How to compare car insurance quotes"]


def test_dev324_a_cooking_question_gets_no_career_cards():
    titles = _titles("help me learn to cook five meals")
    assert "New Accounts Clerks" not in titles and titles == ["Five easy meals to cook at home"]


def test_dev324_everyday_questions_about_saving_get_no_unrelated_occupations():
    for question in ("How do I save for a laptop?", "I want to buy a bike this summer", "How much should I save for a car each week?"):
        assert not [title for title in _titles(question) if title in {item["title"] for item in CAREERS}], question


def test_dev324_one_shared_word_is_not_enough_to_suggest_something():
    assert _titles("What should I bring on the first day?") == []
    assert relevant_advisor_resources("Tell me about rail travel", [_resource("x", "Train schedules and rail passes for Europe in summer")]) == []


def test_dev324_careers_are_still_suggested_when_the_learner_asks_about_careers():
    assert _titles("What careers use welding?")[0] == "Welders, Cutters, Solderers, and Brazers"
    assert "Insurance Appraisers, Auto Damage" in _titles("Tell me about auto insurance jobs")


def test_dev324_a_resource_the_learner_picked_is_still_given_to_coach():
    picked = advisor_resources_for_request("help me learn to cook five meals", EVERYTHING, ["c2"])
    assert [item["resource_uuid"] for item in picked] == ["c2", "a3"]
