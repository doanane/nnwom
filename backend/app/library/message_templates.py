"""Ready-made messages to start from: sermon notes, three points, prayer points,
scripture, a clean light one, an altar call, and a blank one."""

from __future__ import annotations

GOLD = "#ffd36b"
WHITE = "#ffffff"


def _bg(top: str, bottom: str | None = None) -> dict:
    return {"type": "color", "color": top, "color2": bottom or top}


def _shape(kind: str, x, y, w, h, fill="", stroke="", width=0, opacity=1.0, rotate=0) -> dict:
    return {
        "kind": kind, "x": x, "y": y, "w": w, "h": h, "fill": fill,
        "stroke": stroke, "stroke_width": width, "opacity": opacity, "rotate": rotate,
    }


def _slide(label, lines, bg, text="#ffffff", shapes=(), **look) -> dict:
    return {
        "label": label,
        "lines": list(lines),
        "design": {"background": bg, "text_color": text, "shapes": list(shapes), **look},
    }


def _rule(color: str, y: float = 70) -> dict:
    """A short bar under a heading."""
    return _shape("rounded", 42, y, 16, 1.2, fill=color)


def _royal() -> list[dict]:
    bg = _bg("#0b1e4d", "#1f4ea8")
    return [
        _slide(
            "Title",
            ["Sermon title", "Preacher’s name · Date"],
            bg,
            shapes=[_shape("cross", 46, 8, 8, 18, fill=GOLD), _rule(GOLD, 74)],
            position="center",
        ),
        _slide(
            "Scripture",
            ["Book 0:00", "Write the verse here"],
            bg,
            shapes=[_shape("rectangle", 4, 10, 0.8, 80, fill=GOLD)],
            align="left",
        ),
        _slide("Point 1", ["1. First point", "A short line to explain it"], bg,
               shapes=[_shape("rounded", 6, 8, 12, 1.4, fill=GOLD)], align="left", position="center"),
        _slide("Point 2", ["2. Second point", "A short line to explain it"], bg,
               shapes=[_shape("rounded", 6, 8, 12, 1.4, fill=GOLD)], align="left", position="center"),
        _slide("Point 3", ["3. Third point", "A short line to explain it"], bg,
               shapes=[_shape("rounded", 6, 8, 12, 1.4, fill=GOLD)], align="left", position="center"),
        _slide("Key takeaway", ["Key takeaway", "The one thing to remember"], _bg("#1d0733", "#6b2a8f"),
               shapes=[_shape("star", 44, 10, 12, 21, fill=GOLD)]),
        _slide("Closing", ["Thank you", "God bless you"], bg,
               shapes=[_shape("heart", 45, 8, 10, 18, fill="#e05a6d")]),
    ]


def _three_points() -> list[dict]:
    bg = _bg("#3d0f08", "#b4501a")
    cream = "#fff1d6"
    points = [
        _slide(f"Point {n}", [f"Point {n}", "Write it here"], bg, text=cream,
               shapes=[_shape("ellipse", 8, 38, 12, 21, fill=cream, opacity=0.9)], align="left")
        for n in (1, 2, 3)
    ]
    return [
        _slide("Title", ["Sermon title", "Three things we learn"], bg, text=cream,
               shapes=[_rule(cream, 72)]),
        *points,
        _slide("Summary", ["In summary", "1  ·  2  ·  3"], bg, text=cream),
    ]


def _prayer() -> list[dict]:
    bg = _bg("#1d0733", "#6b2a8f")
    lavender = "#e9d7ff"
    points = [
        _slide(
            f"Prayer point {n}",
            [f"Prayer point {n}", "Write the prayer point here"],
            bg,
            text=lavender,
            shapes=[_shape("rounded", 40, 70, 20, 1.2, fill=GOLD)],
        )
        for n in range(1, 6)
    ]
    return [
        _slide("Prayer time", ["Prayer time", "Let us pray"], bg, text=lavender,
               shapes=[_shape("cross", 46, 8, 8, 18, fill=GOLD)]),
        *points,
        _slide("Amen", ["Amen"], bg, text=GOLD, text_size=200),
    ]


def _scripture() -> list[dict]:
    bg = _bg("#041c13", "#1d6b45")
    return [
        _slide("Reading", ["Book 0:00", "Write the verse here"], bg, align="left",
               shapes=[_shape("rectangle", 4, 10, 0.8, 80, fill="#bfe8cf")]),
        _slide("Reading 2", ["Book 0:00", "Write the next verse here"], bg, align="left",
               shapes=[_shape("rectangle", 4, 10, 0.8, 80, fill="#bfe8cf")]),
        _slide("Meaning", ["What it means", "Write the meaning here"], bg),
    ]


def _light() -> list[dict]:
    bg = _bg("#ffffff", "#eef1f6")
    ink = "#141a2b"
    blue = "#2457c5"
    return [
        _slide("Title", ["Sermon title"], bg, text=ink,
               shapes=[_shape("rectangle", 0, 94, 100, 6, fill=blue)]),
        _slide("Notes", ["Main idea", "• First note", "• Second note", "• Third note"], bg, text=ink,
               shapes=[_shape("rectangle", 0, 0, 2, 100, fill=blue)], align="left"),
        _slide("Application", ["This week", "• One thing to do", "• One person to pray for"], bg, text=ink,
               shapes=[_shape("rectangle", 0, 0, 2, 100, fill=blue)], align="left"),
    ]


def _altar() -> list[dict]:
    bg = _bg("#101010", "#303030")
    return [
        _slide("Invitation", ["Come as you are", "God is calling you"], bg,
               shapes=[_shape("cross", 46, 8, 8, 18, fill=GOLD)], text=GOLD),
        _slide("Response", ["If you want to give your life to Christ", "Come forward now"], bg),
        _slide("Prayer", ["Repeat after me…"], bg, text=GOLD),
    ]


def _blank() -> list[dict]:
    return [_slide("Slide 1", ["Type here"], _bg("#000000"))]


TEMPLATES = [
    {"id": "sermon-notes", "name": "Sermon notes", "description": "Title, scripture, three points, takeaway", "build": _royal, "colors": ["#0b1e4d", "#1f4ea8"]},
    {"id": "three-points", "name": "Three points", "description": "Warm colours, one point a slide", "build": _three_points, "colors": ["#3d0f08", "#b4501a"]},
    {"id": "prayer-points", "name": "Prayer points", "description": "Five prayer points and Amen", "build": _prayer, "colors": ["#1d0733", "#6b2a8f"]},
    {"id": "scripture", "name": "Scripture study", "description": "Verses on green, left aligned", "build": _scripture, "colors": ["#041c13", "#1d6b45"]},
    {"id": "clean-light", "name": "Clean and light", "description": "White paper with blue", "build": _light, "colors": ["#ffffff", "#eef1f6"]},
    {"id": "altar-call", "name": "Altar call", "description": "Invitation and response", "build": _altar, "colors": ["#101010", "#303030"]},
    {"id": "blank", "name": "Blank", "description": "One empty slide", "build": _blank, "colors": ["#000000", "#000000"]},
]


def template_list() -> list[dict]:
    return [
        {k: v for k, v in t.items() if k != "build"} | {"slides": len(t["build"]())}
        for t in TEMPLATES
    ]


def template_slides(template_id: str) -> list[dict] | None:
    for template in TEMPLATES:
        if template["id"] == template_id:
            return template["build"]()
    return None
