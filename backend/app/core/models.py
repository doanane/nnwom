"""Request bodies accepted by the API."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Status = Literal["draft", "approved"]
Source = Literal["operator", "remote", "auto"]
LiveAction = Literal[
    "goto",
    "next",
    "prev",
    "section",
    "chorus",
    "black",
    "clear",
    "logo",
    "countdown",
    "media",  # show a picture or video
    "media_play",
    "media_restart",
    "media_mute",
    "media_loop",
    "media_off",
]
Font = Literal[
    "Noto Sans",
    "Arial",
    "Calibri",
    "Georgia",
    "Times New Roman",
    "Trebuchet MS",
    "Verdana",
    "Impact",
]

HEX_COLOR = r"^#[0-9a-fA-F]{6}$"


class SongIn(BaseModel):
    text: str = Field(max_length=100_000)
    status: Status = "approved"


class OnlineSearch(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    heard: bool = False  # True for words picked up by the microphone
    # "saved" answers at once and needs no internet.
    source: Literal["all", "saved", "online"] = "all"
    paid: bool = False  # True only when the operator asks AudD (it charges)
    everything: bool = False  # True to include songs that are not gospel


class TimingAdjust(BaseModel):
    """What the operator sets for one song's automatic slides."""

    tempo: float | None = Field(default=None, ge=0.5, le=2.0)  # 1: as recorded
    delay: float | None = Field(default=None, ge=-30, le=30)  # seconds later
    per_line: float | None = Field(default=None, ge=0, le=30)  # 0: from the words


class Tap(BaseModel):
    time: float = Field(ge=0, le=3600)  # seconds from the start of the song
    text: str = Field(min_length=1, max_length=300)  # first line of the slide


class TimingTaps(BaseModel):
    """The moments the operator pressed Next while the song was sung."""

    taps: list[Tap] = Field(min_length=1, max_length=200)


class OnlineSong(BaseModel):
    """A search result the operator chose to show or to save."""

    title: str = Field(min_length=1, max_length=200)
    artist: str = Field(default="", max_length=200)
    lyrics: str = Field(min_length=1, max_length=20_000)
    source: str = Field(default="", max_length=40)
    show: bool = False
    save: bool = False


class SetlistIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    service_date: date


class SetlistPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    service_date: date | None = None


class ItemIn(BaseModel):
    """A song, or a picture or video, to put in the schedule."""

    song_id: str | None = None
    media_id: str | None = None
    index: int | None = Field(default=None, ge=0)  # leave out to add at the end

    @model_validator(mode="after")
    def one_of_the_two(self):
        if (self.song_id is None) == (self.media_id is None):
            raise ValueError("Send a song_id or a media_id.")
        return self


class ItemPatch(BaseModel):
    sung: bool | None = None
    title: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=500)


class OrderIn(BaseModel):
    item_ids: list[str]


class LiveCommand(BaseModel):
    action: LiveAction
    song_id: str | None = None
    slide_index: int = Field(default=0, ge=0)
    section: int | None = Field(default=None, ge=1)  # 1-based, for "section"
    value: bool | None = None  # on/off actions: omit to toggle
    media_id: str | None = Field(default=None, max_length=64)  # for "media"
    # "countdown": seconds to count; leave out (or value false) to stop.
    seconds: int | None = Field(default=None, ge=1, le=86_400)
    label: str = Field(default="", max_length=100)


class Highlight(BaseModel):
    """The word being sung: word `word` of line `line` of a slide (-1: none)."""

    song_id: str = Field(max_length=64)
    slide_index: int = Field(ge=0)
    line: int = Field(default=0, ge=0, le=20)
    word: int = Field(default=-1, ge=-1, le=200)


class TypedLine(BaseModel):
    line: str = Field(max_length=500)
    draft_id: str | None = None
    new_section: bool = False


RemoteAction = Literal[
    "next",
    "prev",
    "black",
    "clear",
    "logo",
    "goto",  # a slide of the song on screen: slide_index
    "song",  # a song from the search: song_id
    "item",  # an item of the schedule: item_id
    "auto",  # automatic slides: start or stop
    "auto_pause",
    "auto_back",
    "auto_forward",
    "auto_sync",
]


class RemoteCommand(BaseModel):
    action: RemoteAction
    slide_index: int = Field(default=0, ge=0)
    song_id: str | None = Field(default=None, max_length=64)
    item_id: str | None = Field(default=None, max_length=64)


class FollowStatus(BaseModel):
    """What the laptop's automatic slides are doing, for the phone to show."""

    on: bool
    paused: bool = False
    text: str = Field(default="", max_length=200)


class ScheduleOpen(BaseModel):
    file: str = Field(min_length=1, max_length=200)


class SchedulePath(BaseModel):
    path: str = Field(min_length=1, max_length=1000)


class ScheduleData(BaseModel):
    data: dict


class SettingsPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lines_per_slide: int | None = Field(default=None, ge=1, le=5)
    three_as_e: bool | None = None
    auto_save_online: bool | None = None
    auto_save_schedule: bool | None = None
    same_size: bool | None = None
    highlight_words: bool | None = None
    highlight_color: str | None = Field(default=None, pattern=HEX_COLOR)
    font_min: int | None = Field(default=None, ge=12, le=200)
    logo_media: str | None = Field(default=None, max_length=64)
    church_name: str | None = Field(default=None, max_length=100)
    remote_pin: str | None = Field(default=None, pattern=r"^[0-9]{4}$")
    ai_provider: Literal["openai", "gemini", "anthropic", "groq", "openrouter"] | None = None
    ai_key: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_.-]{0,400}$")
    ai_model: str | None = Field(default=None, pattern=r"^[A-Za-z0-9._:/-]{0,80}$")
    audd_token: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{0,100}$")
    listen_engine: Literal["auto", "whisper", "browser"] | None = None
    whisper_language: Literal["en", "auto"] | None = None
    listen_mic: str | None = Field(default=None, max_length=200)
    follow_mode: Literal["time", "words", "both"] | None = None
    follow_seconds: int | None = Field(default=None, ge=0, le=30)
    check_updates: bool | None = None
    scripture_listen: bool | None = None
    scripture_confirm: bool | None = None


class TextBox(BaseModel):
    """Where the words sit on the slide, in percent of its width and height."""

    x: float = Field(ge=0, le=95)
    y: float = Field(ge=0, le=95)
    w: float = Field(ge=5, le=100)
    h: float = Field(ge=5, le=100)


class ThemeData(BaseModel):
    """How lyrics look. Sizes are pixels on a 1080-pixel-high screen."""

    model_config = ConfigDict(extra="ignore")

    font: Font = "Noto Sans"
    text_size: int = Field(default=100, ge=20, le=300)
    bold: bool = True
    italic: bool = False
    uppercase: bool = False
    text_color: str = Field(default="#ffffff", pattern=HEX_COLOR)
    align: Literal["left", "center", "right"] = "center"
    position: Literal["top", "middle", "bottom"] = "middle"
    outline: int = Field(default=0, ge=0, le=8)
    shadow: bool = True
    background_type: Literal["color", "image", "video"] = "color"
    background_color: str = Field(default="#000000", pattern=HEX_COLOR)
    background_color2: str = Field(default="#000000", pattern=HEX_COLOR)
    media_id: str | None = Field(default=None, max_length=64)
    dim: int = Field(default=0, ge=0, le=90)  # darkens a busy background
    transition: Literal["none", "fade"] = "fade"
    show_footer: bool = False  # song title and author on the first slide
    kind: Literal["song", "scripture", "presentation"] = "song"  # which list of themes it is in
    text_box: TextBox | None = None  # None: the usual place, nearly the whole slide


class ThemeIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    data: ThemeData


class SongStyle(BaseModel):
    """Choices for one song. Send null to go back to the usual."""

    model_config = ConfigDict(extra="forbid")

    theme_id: str | None = Field(default=None, max_length=64)
    lines_per_slide: int | None = Field(default=None, ge=1, le=5)
    text_size: int | None = Field(default=None, ge=20, le=300)
    look: dict | None = None


class ImportFile(BaseModel):
    name: str = Field(min_length=1, max_length=260)
    text: str = Field(max_length=100_000)


class ImportIn(BaseModel):
    files: list[ImportFile] = Field(min_length=1, max_length=500)


class SongPackIn(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=500)


class MessageNew(BaseModel):
    template_id: str = "sermon-notes"
    title: str = Field(default="", max_length=200)


class MessageSlide(BaseModel):
    label: str = Field(default="Slide", max_length=60)
    lines: list[str] = Field(default_factory=list, max_length=40)
    design: dict = Field(default_factory=dict)


class MessageIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    slides: list[MessageSlide] = Field(min_length=1, max_length=80)


class MessageImport(BaseModel):
    text: str = Field(max_length=2_000_000)
