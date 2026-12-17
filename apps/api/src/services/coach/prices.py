"""An estimate of what a reply cost, for the Coach sandbox's Session tab (CO-10 R10).

Dollars per million input and output tokens, by model name prefix (longest prefix wins). These are
list prices as of December 2026 and change often; the sandbox shows the total as an estimate and
leaves out models it has no price for.
"""

PER_MILLION: dict[str, tuple[float, float]] = {
    "gpt-4o-mini": (0.15, 0.60),
    "gpt-4o": (2.50, 10.00),
    "gpt-4.1-nano": (0.10, 0.40),
    "gpt-4.1-mini": (0.40, 1.60),
    "gpt-4.1": (2.00, 8.00),
    "gpt-5-nano": (0.05, 0.40),
    "gpt-5-mini": (0.25, 2.00),
    "gpt-5": (1.25, 10.00),
    "claude-haiku": (1.00, 5.00),
    "claude-sonnet": (3.00, 15.00),
    "claude-opus": (5.00, 25.00),
}


def price_of(model: str | None) -> tuple[float, float] | None:
    name = (model or "").lower()
    matches = [prefix for prefix in PER_MILLION if name.startswith(prefix)]
    return PER_MILLION[max(matches, key=len)] if matches else None


def cost_of(model: str | None, input_tokens: int, output_tokens: int) -> float:
    price = price_of(model)
    if price is None:
        return 0.0
    return (input_tokens * price[0] + output_tokens * price[1]) / 1_000_000
