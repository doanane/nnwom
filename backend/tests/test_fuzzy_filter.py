"""The fast first pass of fuzzy search must never lose a real match."""

import random

from rapidfuzz import fuzz
from rapidfuzz.distance import LCSseq

LETTERS = "aeiounmsty"


def noisy(rng: random.Random, text: str) -> str:
    chars = list(text)
    for _ in range(rng.randint(0, 6)):
        spot = rng.randrange(len(chars) + 1)
        kind = rng.choice(("add", "drop", "swap"))
        if kind == "add":
            chars.insert(spot, rng.choice(LETTERS))
        elif chars and kind == "drop":
            chars.pop(spot % len(chars))
        elif chars:
            chars[spot % len(chars)] = rng.choice(LETTERS)
    return "".join(chars)


def test_first_pass_keeps_every_match():
    rng = random.Random(7)
    matches = 0
    for _ in range(60_000):
        query = "".join(rng.choices(LETTERS, k=rng.randint(4, 24)))
        around = "".join(rng.choices(LETTERS, k=rng.randint(0, 12)))
        cut = rng.randint(0, len(around))
        line = noisy(rng, around[:cut] + query + around[cut:])
        if len(line) < int(len(query) * 0.8):
            continue
        if fuzz.partial_ratio(query, line) >= 80:
            matches += 1
            assert LCSseq.similarity(query, line) >= int(len(query) * 0.64)
    assert matches > 10_000
