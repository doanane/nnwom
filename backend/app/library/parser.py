"""Lyrics text format: parse text into a song, export a song back to text,
and split a song into slides.

Format (see PROJECT_BRIEF.md section 8):

    Title: Amazing Grace
    Artist: John Newton
    Language: english
    Order: V1 V2 V3

    [Verse 1]
    Amazing grace, how sweet the sound
    That saved a wretch like me
"""

import re
import unicodedata
from dataclasses import dataclass, field

SECTION_TYPES = (
    "verse",
    "chorus",
    "pre-chorus",
    "bridge",
    "vamp",
    "tag",
    "intro",
    "ending",
    "other",
)

# Name written in the file -> section type.
_SECTION_NAMES = {
    "verse": "verse",
    "chorus": "chorus",
    "pre-chorus": "pre-chorus",
    "pre chorus": "pre-chorus",
    "prechorus": "pre-chorus",
    "bridge": "bridge",
    "vamp": "vamp",
    "tag": "tag",
    "intro": "intro",
    "ending": "ending",
}

# Section type -> name used in labels and on export.
_DISPLAY_NAMES = {
    "verse": "Verse",
    "chorus": "Chorus",
    "pre-chorus": "Pre-chorus",
    "bridge": "Bridge",
    "vamp": "Vamp",
    "tag": "Tag",
    "intro": "Intro",
    "ending": "Ending",
}

# Short codes used in the Order: header, e.g. "V1 C V2 C B C".
_ORDER_CODES = {
    "v": "verse",
    "c": "chorus",
    "pc": "pre-chorus",
    "b": "bridge",
    "vp": "vamp",
    "vamp": "vamp",
    "t": "tag",
    "i": "intro",
    "e": "ending",
}

_HEADER_RE = re.compile(r"^(title|artist|languages?|credit|order)\s*:\s*(.*)$", re.I)
_SECTION_RE = re.compile(r"^\[\s*(.+?)\s*\]$")
_NAME_NUMBER_RE = re.compile(r"^(.*?)\s*(\d+)?$")
_ORDER_TOKEN_RE = re.compile(r"^([a-z-]+?)(\d+)?$")

DEFAULT_LINES_PER_SLIDE = 2
MIN_LINES_PER_SLIDE = 1
MAX_LINES_PER_SLIDE = 5


class ParseError(ValueError):
    """The lyrics text cannot be turned into a song."""


@dataclass
class Section:
    type: str
    label: str
    lines: list[str] = field(default_factory=list)
    number: int | None = None


@dataclass
class Song:
    title: str
    artist: str | None = None
    languages: list[str] = field(default_factory=list)
    credit: str | None = None
    order: str | None = None
    sections: list[Section] = field(default_factory=list)


@dataclass
class Slide:
    index: int  # position in the slide list
    section_index: int  # position of the section in song.sections
    section_label: str
    section_type: str
    first_line: int  # position of the first line within its section
    lines: list[str]
    decor: dict = field(default_factory=dict)  # a message slide's own look


# ---------------------------------------------------------------- parsing


def _clean_lines(text: str) -> list[str]:
    text = unicodedata.normalize("NFC", text.lstrip("﻿"))
    return [line.strip() for line in text.splitlines()]


def parse_section_header(line: str) -> Section | None:
    """Return an empty Section if `line` is a [Section] header, else None."""
    match = _SECTION_RE.match(line)
    if not match:
        return None
    inner = match.group(1)
    name, number = _NAME_NUMBER_RE.match(inner).groups()
    section_type = _SECTION_NAMES.get(" ".join(name.lower().split()))
    if section_type is None:
        # Unknown name such as [Response]: keep the label exactly as written.
        return Section(type="other", label=inner)
    num = int(number) if number else None
    label = _DISPLAY_NAMES[section_type] + (f" {num}" if num is not None else "")
    return Section(type=section_type, label=label, number=num)


def section_from_label(section_type: str, label: str) -> Section:
    """Rebuild a Section (including its number) from a stored type and label."""
    parsed = parse_section_header(f"[{label}]")
    number = parsed.number if parsed and parsed.type == section_type else None
    return Section(type=section_type, label=label, number=number)


def _parse_headers(lines: list[str], song: Song) -> int:
    """Fill song metadata from the header lines. Return index of the body."""
    i = 0
    while i < len(lines):
        match = _HEADER_RE.match(lines[i])
        if not match:
            break
        key, value = match.group(1).lower(), match.group(2).strip()
        if key == "title":
            song.title = value
        elif key == "artist":
            song.artist = value or None
        elif key.startswith("language"):
            song.languages = [p.strip().lower() for p in value.split(",") if p.strip()]
        elif key == "credit":
            song.credit = value or None
        elif key == "order":
            song.order = value or None
        i += 1
    return i


def _parse_body_with_headers(lines: list[str]) -> list[Section]:
    sections: list[Section] = []
    for line in lines:
        header = parse_section_header(line)
        if header:
            sections.append(header)
        elif line:
            if not sections:
                # Lyrics before the first header become an unnumbered verse.
                sections.append(Section(type="verse", label="Verse"))
            sections[-1].lines.append(line)
    return sections


def _parse_body_by_blocks(lines: list[str]) -> list[Section]:
    sections: list[Section] = []
    block: list[str] = []
    for line in [*lines, ""]:
        if line:
            block.append(line)
        elif block:
            n = len(sections) + 1
            sections.append(Section("verse", f"Verse {n}", block, n))
            block = []
    return sections


def read_headers(text: str) -> tuple[Song, list[str]]:
    """Split lyrics text into the song's details and the lines of its body.

    Raises ParseError if there is no title.
    """
    lines = _clean_lines(text)
    while lines and not lines[0]:
        lines.pop(0)
    song = Song(title="")
    body = lines[_parse_headers(lines, song) :]
    if not song.title:
        raise ParseError("The song needs a 'Title:' line at the top.")
    return song, body


def parse_song(text: str) -> Song:
    """Parse lyrics text into a Song. Raises ParseError if there is no title."""
    song, body = read_headers(text)
    if any(parse_section_header(line) for line in body):
        song.sections = _parse_body_with_headers(body)
    else:
        song.sections = _parse_body_by_blocks(body)
    return song


# ---------------------------------------------------------------- export


def export_song(song: Song) -> str:
    """Write a Song back to the text format.

    The output is canonical: parse_song(export_song(s)) == s, and exporting
    canonical text after parsing gives back the same text.
    """
    out = [f"Title: {song.title}"]
    if song.artist:
        out.append(f"Artist: {song.artist}")
    if song.languages:
        out.append(f"Language: {', '.join(song.languages)}")
    if song.credit:
        out.append(f"Credit: {song.credit}")
    if song.order:
        out.append(f"Order: {song.order}")
    for section in song.sections:
        out.append("")
        out.append(f"[{section.label}]")
        out.extend(section.lines)
    return "\n".join(out) + "\n"


# ---------------------------------------------------------------- order


def _section_matches(section: Section, token: str) -> bool:
    match = _ORDER_TOKEN_RE.match(token)
    if match:
        code, number = match.groups()
        section_type = _ORDER_CODES.get(code) or _SECTION_NAMES.get(code)
        if section_type == section.type:
            wanted = int(number) if number else None
            # "C" matches "Chorus" or "Chorus 1"; "V1" matches an unnumbered "Verse".
            if wanted == section.number or {wanted, section.number} <= {None, 1}:
                return True
    # Fall back to the label without spaces, e.g. "Response" or "Verse1".
    return token == section.label.lower().replace(" ", "")


def resolve_order(song: Song) -> tuple[list[int], list[str]]:
    """Turn song.order into section indices.

    Returns (indices, unknown_tokens). Without an order, every section is used
    once in written order.
    """
    if not song.order:
        return list(range(len(song.sections))), []
    indices: list[int] = []
    unknown: list[str] = []
    for raw in song.order.split():
        token = raw.lower()
        found = next(
            (i for i, s in enumerate(song.sections) if _section_matches(s, token)),
            None,
        )
        if found is None:
            unknown.append(raw)
        else:
            indices.append(found)
    return indices, unknown


# ---------------------------------------------------------------- slides


def build_slides(
    song: Song,
    lines_per_slide: int = DEFAULT_LINES_PER_SLIDE,
    use_order: bool = True,
    include_unused: bool = False,
) -> list[Slide]:
    """Split a song into slides. A slide never spans two sections.

    With `use_order`, sections follow the song's Order: header (repeats
    included); unknown order codes are skipped. If the order resolves to
    nothing, sections are used in written order. With `include_unused`,
    sections the order leaves out are added at the end, so they can still be
    reached during spontaneous worship.
    """
    if not MIN_LINES_PER_SLIDE <= lines_per_slide <= MAX_LINES_PER_SLIDE:
        raise ValueError(
            f"lines_per_slide must be {MIN_LINES_PER_SLIDE}-{MAX_LINES_PER_SLIDE}"
        )
    indices = resolve_order(song)[0] if use_order else []
    if not indices:
        indices = list(range(len(song.sections)))
    if include_unused:
        indices += [i for i in range(len(song.sections)) if i not in indices]
    slides: list[Slide] = []
    for section_index in indices:
        section = song.sections[section_index]
        for start in range(0, len(section.lines), lines_per_slide):
            slides.append(
                Slide(
                    index=len(slides),
                    section_index=section_index,
                    section_label=section.label,
                    section_type=section.type,
                    first_line=start,
                    lines=section.lines[start : start + lines_per_slide],
                )
            )
    return slides
