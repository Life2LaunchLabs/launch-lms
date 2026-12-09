"""The words for the choice options learners picked in older activities, by id.

Strengths, values and goal picks were saved as option ids ("curious") by the retired Launch Ready
activities; the portfolio and the threshold still show them as words ("Curious"). Kept when Launch
Ready was removed (C-9, DEV-349), so a learner's picks read the same.
"""

from __future__ import annotations

OPTION_TEXTS: dict[str, str] = {
    'higher_education': 'Get into school or training', 'employment': 'Find project or an internship',
    'self_starting': 'Grow something I’m building', 'show_people': 'Show people what I can do',
    'not_sure': 'Figure out what comes next', 'education': 'School or college', 'training': 'Program or training',
    'volunteering': 'Volunteering or community', 'experience': 'Building something', 'other': 'Exploring what’s next',
    'creative': 'Creative', 'curious': 'Curious', 'reliable': 'Reliable', 'collaborative': 'Collaborative',
    'determined': 'Determined', 'empathetic': 'Empathetic', 'resourceful': 'Resourceful', 'patient': 'Patient',
    'bold': 'Bold', 'thoughtful': 'Thoughtful', 'achievement': 'Achievement', 'adventure': 'Adventure',
    'curiosity': 'Curiosity', 'creativity': 'Creativity', 'growth': 'Growth', 'learning': 'Learning',
    'excellence': 'Excellence', 'independence': 'Independence', 'belonging': 'Belonging', 'compassion': 'Compassion',
    'friendship': 'Friendship', 'family': 'Family', 'generosity': 'Generosity', 'kindness': 'Kindness', 'love': 'Love',
    'respect': 'Respect', 'trust': 'Trust', 'authenticity': 'Authenticity', 'courage': 'Courage',
    'fairness': 'Fairness', 'gratitude': 'Gratitude', 'honesty': 'Honesty', 'integrity': 'Integrity',
    'responsibility': 'Responsibility', 'perseverance': 'Perseverance', 'balance': 'Balance', 'freedom': 'Freedom',
    'fun': 'Fun', 'health': 'Health', 'joy': 'Joy', 'simplicity': 'Simplicity', 'stability': 'Stability',
    'wellbeing': 'Wellbeing', 'community': 'Community', 'contribution': 'Contribution', 'justice': 'Justice',
    'leadership': 'Leadership', 'nature': 'Nature', 'service': 'Service', 'sustainability': 'Sustainability',
    'wisdom': 'Wisdom', 'set_public': 'Make my portfolio public',
}


def option_text(option_id: str) -> str:
    return OPTION_TEXTS.get(option_id, "")
