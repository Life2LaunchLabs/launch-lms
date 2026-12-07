"""Whether a resource fits what the learner asked closely enough for Coach to suggest it (CO-4, DEV-324).

Coach used to suggest any resource sharing one word with the message, so "Look up what insurance costs" on a car goal
brought up Insurance Appraiser and Rail Car Repairer. Now a resource fits only when it shares two or more meaningful
words with the message, or the shared words make up at least half of its title; and a career fits only when the
learner is asking about careers or jobs.
"""

from __future__ import annotations

import re

# Words that come with nearly every question about a goal, so they say nothing about what the resource is for.
CHAT_WORDS = {
    "goal", "goals", "step", "steps", "plan", "plans", "start", "started", "get", "getting", "need", "needs", "know",
    "like", "make", "find", "look", "up", "out", "some", "any", "more", "most", "best", "good", "new", "now", "next",
    "should", "could", "would", "will", "does", "did", "doing", "first", "ideas", "idea", "tell", "give", "show",
    "learn", "try", "way", "ways", "things", "thing", "lot", "really", "just", "also", "have", "has", "had", "been",
    "into", "your", "our", "their", "they", "them", "there", "then", "than", "when", "why", "who", "whom", "was",
    "were", "not", "but", "all", "one", "two", "three", "five", "time", "today", "week", "year", "years", "day", "days",
}
# Words that say the learner is asking about careers, jobs or work.
CAREER_WORDS = {
    "career", "careers", "job", "jobs", "occupation", "occupations", "profession", "professions", "work", "working",
    "worker", "become", "becoming", "salary", "salaries", "pay", "pays", "wage", "wages", "hire", "hiring", "hired",
    "employer", "employers", "employment", "industry", "industries", "field", "fields", "apprenticeship",
    "apprenticeships", "trade", "trades", "internship", "internships", "occupational",
}


def meaningful(terms: set[str]) -> set[str]:
    return {term for term in terms if term not in CHAT_WORDS}


def asks_about_careers(query_terms: set[str]) -> bool:
    return bool(query_terms & CAREER_WORDS)


def fits(query_terms: set[str], resource: dict, fields: list[tuple[int, set[str]]]) -> bool:
    """`fields` is (weight, shared words) per field, the title first, as relevant_advisor_resources builds it."""
    kind = resource.get("resource_type") or ""
    if str(getattr(kind, "value", kind)) == "career" and not asks_about_careers(query_terms):
        return False
    shared = meaningful(set().union(*(terms for _weight, terms in fields))) if fields else set()
    if len(shared) >= 2:
        return True
    title_terms = meaningful({term for term in re.findall(r"[a-z0-9]+", str(resource.get("title") or "").casefold()) if len(term) > 2})
    in_title = meaningful(fields[0][1]) if fields else set()
    return bool(in_title) and len(in_title) * 2 >= len(title_terms)
