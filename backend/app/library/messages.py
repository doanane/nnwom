"""Messages: presentations made for a sermon, with their own look for each slide.

A message is stored like a song (one section for each slide, so the schedule,
Preview, Live, the phone and the projector all work with it), plus a design: for
each slide a background, colours and shapes.
"""

from __future__ import annotations

import re
from collections.abc import Callable

from app.library.parser import Section, Song, Slide

SHAPES = (
    "rectangle",
    "rounded",
    "ellipse",
    "triangle",
    "line",
    "arrow",
    "cross",
    "star",
    "heart",
    "diamond",
)
BLANK = "\u200b"  # the one invisible "line" of a slide with no words
MAX_SHAPES = 30
MAX_TEXTS = 20
MAX_SLIDES = 80
_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


def _color(value, usual: str | None = None) -> str | None:
    return value if isinstance(value, str) and _COLOR.match(value) else usual


def _number(value, low: float, high: float, usual: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return usual
    return max(low, min(high, number))


def clean_shape(raw: dict, number: int) -> dict | None:
    if not isinstance(raw, dict) or raw.get("kind") not in SHAPES:
        return None
    return {
        "id": str(raw.get("id") or f"s{number}")[:20],
        "kind": raw["kind"],
        "x": _number(raw.get("x"), -50, 150, 40),
        "y": _number(raw.get("y"), -50, 150, 40),
        "w": _number(raw.get("w"), 1, 200, 20),
        "h": _number(raw.get("h"), 0, 200, 20),
        "fill": _color(raw.get("fill"), "") or "",
        "stroke": _color(raw.get("stroke"), "") or "",
        "stroke_width": _number(raw.get("stroke_width"), 0, 40, 0),
        "opacity": _number(raw.get("opacity"), 0.05, 1, 1),
        "rotate": _number(raw.get("rotate"), -360, 360, 0),
    }


def clean_box(raw) -> dict | None:
    """Where the slide's own words go: a box in percentages of the screen."""
    if not isinstance(raw, dict):
        return None
    return {
        "x": _number(raw.get("x"), -20, 95, 5),
        "y": _number(raw.get("y"), -20, 95, 6),
        "w": _number(raw.get("w"), 5, 140, 90),
        "h": _number(raw.get("h"), 3, 140, 88),
    }


def clean_text(raw: dict, number: int) -> dict | None:
    """A text box placed anywhere on the slide."""
    if not isinstance(raw, dict) or not isinstance(raw.get("text"), str):
        return None
    return {
        "id": str(raw.get("id") or f"t{number}")[:20],
        "text": raw["text"][:600],
        "x": _number(raw.get("x"), -50, 150, 20),
        "y": _number(raw.get("y"), -50, 150, 40),
        "w": _number(raw.get("w"), 3, 200, 60),
        "h": _number(raw.get("h"), 2, 200, 18),
        "color": _color(raw.get("color"), "#ffffff"),
        "size": int(_number(raw.get("size"), 10, 400, 60)),  # pixels on a 1080 screen
        "align": raw.get("align") if raw.get("align") in ("left", "center", "right") else "center",
        "bold": raw.get("bold") is not False,
        "italic": raw.get("italic") is True,
    }


def clean_slide_design(raw) -> dict:
    """One slide's look, with every value checked. Anything odd is dropped."""
    raw = raw if isinstance(raw, dict) else {}
    out: dict = {}
    background = raw.get("background")
    if isinstance(background, dict) and background.get("type") in (
        "color",
        "image",
        "video",
    ):
        out["background"] = {
            "type": background["type"],
            "color": _color(background.get("color"), "#000000"),
            "color2": _color(background.get("color2"), None),
            "media_id": str(background.get("media_id") or "")[:64] or None,
            "dim": int(_number(background.get("dim"), 0, 90, 30)),
        }
    for key in ("text_color",):
        if _color(raw.get(key)):
            out[key] = raw[key]
    if raw.get("text_size") is not None:
        out["text_size"] = int(_number(raw["text_size"], 20, 300, 100))
    if raw.get("align") in ("left", "center", "right"):
        out["align"] = raw["align"]
    if raw.get("position") in ("top", "center", "bottom"):
        out["position"] = raw["position"]
    if raw.get("bold") in (True, False):
        out["bold"] = raw["bold"]
    if isinstance(raw.get("font"), str) and raw["font"].strip():
        out["font"] = raw["font"].strip()[:60]
    if (box := clean_box(raw.get("text_box"))) is not None:
        out["text_box"] = box
    texts = raw.get("texts")
    out["texts"] = [
        text
        for number, item in enumerate(texts[:MAX_TEXTS] if isinstance(texts, list) else [])
        if (text := clean_text(item, number))
    ]
    shapes = raw.get("shapes")
    out["shapes"] = [
        shape
        for number, item in enumerate(shapes[:MAX_SHAPES] if isinstance(shapes, list) else [])
        if (shape := clean_shape(item, number))
    ]
    return out


def clean_label(label) -> str:
    text = re.sub(r"[\[\]\r\n]+", " ", str(label or "")).strip()
    return text[:60] or "Slide"


def clean_lines(lines) -> list[str]:
    if isinstance(lines, str):
        lines = lines.splitlines()
    return [str(line).strip()[:300] for line in lines if str(line).strip()]


def build_message(title: str, slides: list[dict]) -> tuple[Song, dict]:
    """A song and a design from the editor's slides: [{label, lines, design}]."""
    slides = slides[:MAX_SLIDES]
    song = Song(
        title=title.strip()[:200] or "Presentation",
        sections=[
            Section(
                "other",
                clean_label(s.get("label")),
                clean_lines(s.get("lines", [])) or [BLANK],
            )
            for s in slides
        ],
    )
    # A slide with no words (only shapes or a picture) still needs one line.
    design = {"slides": [clean_slide_design(s.get("design")) for s in slides]}
    return song, design


def apply_design(
    slides: list[Slide],
    design: dict,
    media_for: Callable[[str], dict | None],
) -> list[Slide]:
    """Give each slide the look of its section. Pictures and videos are looked
    up here, so a deleted one simply becomes the background colour."""
    looks = design.get("slides", []) if isinstance(design, dict) else []
    for slide in slides:
        look = looks[slide.section_index] if slide.section_index < len(looks) else {}
        look = dict(look)
        background = look.get("background")
        if background:
            background = dict(background)
            item = media_for(background["media_id"]) if background.get("media_id") else None
            if background["type"] != "color" and (
                item is None or item["kind"] != background["type"]
            ):
                background["type"] = "color"
            background["url"] = item["url"] if item else None
            look["background"] = background
        slide.decor = look
    return slides
