"""DEV-332: a portfolio item a coach activity makes carries each written answer's label once, as the finish screen shows it."""

from __future__ import annotations

from src.services.coach import activity_made

SCRIPT = {
    "beats": [
        {"id": "job", "kind": "ask", "card": {"type": "blanks", "sentence": "A good summer job lets me ___ and be ___."}},
        {"id": "words", "kind": "ask", "card": {"type": "own_words"}},
        {"id": "picks", "kind": "ask", "card": {"type": "pick_some"}},
    ],
    "result": {"title": "My summer job", "sections": [
        {"label": "A good summer job", "answer": "job"},
        {"label": "In my words", "answer": "words"},
        {"label": "What I like", "answer": "picks", "look": "chips"},
    ]},
}
ANSWERS = {"job": {"Blank 1": "help people", "Blank 2": "outside"}, "words": "A great job would feel like a team.", "picks": ["Music", "Friends"]}


def test_dev332_the_project_text_and_experience_summary_carry_each_label_once():
    sections = activity_made.made(SCRIPT, ANSWERS)
    assert sections[0]["items"] == ["A good summer job: A good summer job lets me help people and be outside."]
    assert activity_made._writeup(sections).split("\n") == [
        "A good summer job: A good summer job lets me help people and be outside.",
        "In my words: A great job would feel like a team.",
        "What I like: Music, Friends",
    ]


def test_dev332_a_section_without_a_label_is_just_its_answers():
    sections = [{"label": "", "items": ["Music", "Friends"]}]
    assert activity_made._writeup(sections) == "Music, Friends"
