"""The AI assistant: answers shaped for slides.

The church puts one key (OpenAI, Gemini, Anthropic and others) in Settings, or in
the AI Assistant tab, and nobody on the media team signs in anywhere. Each mode adds its own instructions, so what
comes back is already short lines in slides: a blank line between slides.
"""

from __future__ import annotations

import json
import re
import threading
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterator
from typing import Any

TIMEOUT = 8  # seconds of silence before giving up; the words themselves stream
MAX_PROMPT = 3000
MAX_HISTORY = 8  # earlier messages sent along, so "make it shorter" works
MAX_ANSWER = 700  # tokens

COMMON = (
    "You are the assistant inside Nnwom, a presentation app that church "
    "media teams in Ghana use for songs and sermons. Your answer is shown on a big "
    "screen to the congregation, so write slides. Rules: plain text only; no "
    "markdown, no asterisks, no emojis, no bullet symbols; no numbering unless it "
    "is asked for. Each slide has 1 to 4 short lines, at most about 8 words a line. "
    "Put exactly one blank line between slides. Start with the content itself, "
    "never with an introduction such as 'Sure' or 'Here is', and add no closing "
    "remarks. Never write out the words of any song, not even a few lines, because "
    "you cannot know them and would make them up; if asked for song words, only say: "
    "Use Find a song. "
    "Answer in the language of the request (English, Twi, ...). "
)

MODES: dict[str, dict[str, str]] = {
    "ask": {
        "label": "Ask anything",
        "hint": "Ask anything for the service",
        "system": "Help with whatever the church media team asks for the service. ",
    },
    "prayer": {
        "label": "Prayer topic",
        "hint": "A prayer topic, e.g. healing for the nation",
        "system": (
            "The user gives a prayer topic. Write prayer points, one slide each: a "
            "heading of 2 to 4 words on the first line, then one short line to pray. "
            "Write 5 points unless a number is asked for, and end with a last slide: Amen. "
        ),
    },
    "scripture": {
        "label": "Scripture",
        "hint": "A reference (John 3:16) or a topic (verses on faith)",
        "system": (
            "The user gives a Bible reference or a topic. For each verse, one slide: "
            "the reference on the first line, then the verse split into short lines. "
            "Use the King James Version unless another version is asked for. Never "
            "invent a verse: if you are not sure of the exact words, give only the "
            "reference and the line 'Check the wording in your Bible'. "
        ),
    },
    "reword": {
        "label": "Reword",
        "hint": "Paste text to say in simpler, shorter words",
        "system": (
            "Rewrite the text the user gives in simpler, clearer words, keeping its "
            "meaning and the language it is in. Give one version, split into slides. "
        ),
    },
    "sermon": {
        "label": "Sermon point",
        "hint": "The pastor's notes, or a sermon topic",
        "system": (
            "Turn the pastor's notes or topic into sermon slides: a title slide; one "
            "slide for each point (a short heading, then one short line); a scripture "
            "slide only if a scripture is given or asked for; a last slide with the "
            "key takeaway. "
        ),
    },
    "announcement": {
        "label": "Announcement",
        "hint": "Details: what, when, where, who to call",
        "system": (
            "Turn the details into announcement slides: a heading slide, then the "
            "date and time, the place, and who to contact. Use only the details "
            "given; never invent a date, place or number, and leave out what is "
            "missing. "
        ),
    },
    "songs": {
        "label": "Song ideas",
        "hint": "Suggest songs for a theme, or ask about a song",
        "system": (
            "Help choose or understand worship songs. Never write out a song's "
            "lyrics. To suggest songs, give lines of the form "
            "'Title - Singer', at most 4 to a slide, with real songs only. To "
            "explain a song, give its theme and message in a few short lines. "
        ),
    },
}


class AssistantError(Exception):
    def __init__(self, message: str, code: int = 0) -> None:
        super().__init__(message)
        self.code = code  # the service's HTTP status, when it gave one


# kind: how the service talks. "openai" covers every service that copies OpenAI's API.
PROVIDERS: dict[str, dict[str, str]] = {
    "gemini": {
        "label": "Google Gemini",
        "kind": "gemini",
        "url": "https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse",
        "model": "gemini-2.5-flash",
    },
    "openai": {
        "label": "OpenAI (ChatGPT)",
        "kind": "openai",
        "url": "https://api.openai.com/v1/chat/completions",
        "model": "gpt-4o-mini",
    },
    "anthropic": {
        "label": "Anthropic",
        "kind": "anthropic",
        "url": "https://api.anthropic.com/v1/messages",
        "model": "claude-haiku-5-5",
    },
    "groq": {
        "label": "Groq",
        "kind": "openai",
        "url": "https://api.groq.com/openai/v1/chat/completions",
        "model": "llama-3.3-70b-versatile",
    },
    "openrouter": {
        "label": "OpenRouter",
        "kind": "openai",
        "url": "https://openrouter.ai/api/v1/chat/completions",
        "model": "openai/gpt-4o-mini",
    },
}


# A model that is not for this account, or is busy: another one may answer.
TRY_NEXT = (400, 404, 408, 429, 500, 503)
GEMINI_MODELS = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200"


def _open(request: urllib.request.Request) -> Any:
    return urllib.request.urlopen(request, timeout=TIMEOUT)


def _clean_history(history: list[dict]) -> list[dict]:
    out = []
    for item in history[-MAX_HISTORY:]:
        role, content = item.get("role"), item.get("content")
        if role in ("user", "assistant") and isinstance(content, str) and content.strip():
            out.append({"role": role, "content": content[:MAX_PROMPT]})
    return out


def build_request(
    provider: str, key: str, model: str, system: str, turns: list[dict], limit: int, quick: bool = True
):
    """The HTTP request that asks `provider` for a streamed answer."""
    info = PROVIDERS[provider]
    model = model or info["model"]
    url = info["url"].format(model=urllib.parse.quote(model, safe=""))
    headers = {"Content-Type": "application/json"}
    if info["kind"] == "gemini":
        headers["x-goog-api-key"] = key
        config: dict[str, Any] = {"maxOutputTokens": limit}
        if re.match(r"gemini-2\.\d+-flash", model):
            config["thinkingConfig"] = {"thinkingBudget": 0}  # no waiting while it thinks
        else:
            config["maxOutputTokens"] = limit * 3  # newer models think first, using up some
            if quick and model.startswith("gemini-3"):
                config["thinkingConfig"] = {"thinkingLevel": "minimal"}  # answer at once
        body: dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [
                {"role": "model" if t["role"] == "assistant" else "user", "parts": [{"text": t["content"]}]}
                for t in turns
            ],
            "generationConfig": config,
        }
    elif info["kind"] == "anthropic":
        headers["x-api-key"] = key
        headers["anthropic-version"] = "2023-06-01"
        body = {"model": model, "system": system, "messages": turns, "max_tokens": limit, "stream": True}
    else:
        headers["Authorization"] = f"Bearer {key}"
        body = {
            "model": model,
            "messages": [{"role": "system", "content": system}, *turns],
            "stream": True,
            ("max_completion_tokens" if provider == "openai" else "max_tokens"): limit,
        }
    return urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers)


def _piece(kind: str, payload: dict) -> str:
    """The new words in one streamed message."""
    try:
        if kind == "gemini":
            return "".join(p.get("text", "") for p in payload["candidates"][0]["content"]["parts"])
        if kind == "anthropic":
            return payload["delta"].get("text", "") if payload.get("type") == "content_block_delta" else ""
        return payload["choices"][0]["delta"].get("content") or ""
    except (KeyError, IndexError, AttributeError, TypeError):
        return ""


class Assistant:
    def __init__(
        self,
        get_setting: Callable[[str], Any],
        open_url: Callable = _open,
        put_setting: Callable[[str, Any], None] | None = None,
    ) -> None:
        self._get = get_setting
        self._put = put_setting
        self._open = open_url
        self._models: dict[str, str] = {}
        self._plain: set[str] = set()  # models that refused the "answer at once" setting

    @property
    def ready(self) -> bool:
        return bool(self._get("ai_key"))

    @property
    def provider(self) -> str:
        chosen = self._get("ai_provider")
        return chosen if chosen in PROVIDERS else "gemini"

    def messages(self, mode: str, prompt: str, history: list[dict]) -> tuple[str, list[dict]]:
        chosen = MODES.get(mode) or MODES["ask"]
        turns = [*_clean_history(history), {"role": "user", "content": prompt[:MAX_PROMPT]}]
        return COMMON + chosen["system"], turns

    def stream(self, mode: str, prompt: str, history: list[dict] | None = None) -> Iterator[str]:
        """The answer, a few words at a time."""
        key = self._get("ai_key")
        if not key:
            raise AssistantError("Add your AI key first.")
        system, turns = self.messages(mode, prompt, history or [])
        yield from self._run(self.provider, key, self._get("ai_model"), system, turns, MAX_ANSWER)

    def check(self, provider: str, key: str, model: str) -> None:
        """Ask for one word. Raises AssistantError when the key does not work."""
        if provider not in PROVIDERS:
            raise AssistantError("Choose a service first.")
        if not key:
            raise AssistantError("Paste the key first.")
        if provider == "gemini" and not model:  # listing the models proves the key, fast
            self._models[key] = self._gemini_models(key)[0]
            return
        turns = [{"role": "user", "content": "Reply with the single word OK."}]
        for _ in self._run(provider, key, model, "Answer in one word.", turns, 16):
            break

    def warm(self) -> None:
        """Look up Google's model for this key now, so the first question is quick."""
        key = self._get("ai_key")
        if self.provider != "gemini" or not key or self._get("ai_model") or key in self._models:
            return

        def look() -> None:
            try:
                self._models[key] = self._gemini_models(key)[0]
            except AssistantError:
                pass

        threading.Thread(target=look, daemon=True).start()

    def _gemini_models(self, key: str) -> list[str]:
        """The fast models this key may use, newest first. Google's model names change
        and differ between accounts (an old one stops working for new accounts), so
        the account is asked what it has."""
        request = urllib.request.Request(GEMINI_MODELS, headers={"x-goog-api-key": key})
        try:
            with self._open(request) as response:
                listed = json.loads(b"".join(response).decode("utf-8", "replace"))["models"]
        except urllib.error.HTTPError as error:
            raise AssistantError(_explain(error, "Google Gemini"), error.code) from error
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise _unreachable(error) from error
        except (ValueError, KeyError, TypeError):
            return [PROVIDERS["gemini"]["model"]]
        names = [
            m["name"].removeprefix("models/")
            for m in listed
            if "generateContent" in m.get("supportedGenerationMethods", [])
        ]
        plain = [
            n for n in names
            if n.startswith("gemini") and "flash" in n
            and not re.search(r"image|tts|live|audio|embed|thinking|exp|vision|robotics|computer", n)
        ]

        def rank(name: str):
            number = re.match(r"gemini-(\d+(?:\.\d+)?)", name)
            return (-(float(number.group(1)) if number else 0), "lite" not in name, "preview" in name, name)

        found = sorted(plain, key=rank)[:5]
        if not found:
            raise AssistantError("This Google key has no model that can write text.")
        return found

    def _remembered(self, key: str) -> str | None:
        """The model that worked last time, kept so a restart does not search again."""
        saved = self._get("ai_model_found") or ""
        tail, _, name = saved.partition("|")
        return name if name and tail == key[-8:] else None

    def _remember_now(self, key: str, name: str) -> None:
        self._models[key] = name
        if self._put and self._remembered(key) != name:
            self._put("ai_model_found", f"{key[-8:]}|{name}")

    def _gemini_order(self, key: str, cached: str | None) -> Iterator[str]:
        """The remembered model first; the account's list only if it is needed."""
        if cached:
            yield cached
        for name in self._gemini_models(key):
            if name != cached:
                yield name

    def _run(self, provider, key, model, system, turns, limit) -> Iterator[str]:
        if provider != "gemini" or model:
            yield from self._stream(provider, key, model, system, turns, limit)
            return
        cached = self._models.get(key) or self._remembered(key)
        failure = None
        for name in self._gemini_order(key, cached):
            started = False
            try:
                for piece in self._stream(provider, key, name, system, turns, limit):
                    if not started:
                        self._remember_now(key, name)
                    started = True
                    yield piece
                self._remember_now(key, name)
                return
            except AssistantError as error:
                if started or error.code not in TRY_NEXT:
                    raise
                failure = error  # this model is not for this account; try the next
                self._models.pop(key, None)
        raise failure or AssistantError("This Google key has no model that can write text.")

    def _stream(self, provider, key, model, system, turns, limit) -> Iterator[str]:
        kind = PROVIDERS[provider]["kind"]
        quick = model not in self._plain
        request = build_request(provider, key, model, system, turns, limit, quick)
        try:
            with self._open(request) as response:
                for raw in response:
                    line = raw.decode("utf-8", "replace").strip()
                    if not line.startswith("data:"):
                        continue
                    payload = line[5:].strip()
                    if payload == "[DONE]":
                        return
                    try:
                        text = _piece(kind, json.loads(payload))
                    except ValueError:
                        continue
                    if text:
                        yield text
        except urllib.error.HTTPError as error:
            if error.code == 400 and quick and provider == "gemini" and model.startswith("gemini-3"):
                self._plain.add(model)  # this model does not take the quick setting
                yield from self._stream(provider, key, model, system, turns, limit)
                return
            raise AssistantError(_explain(error, PROVIDERS[provider]["label"]), error.code) from error
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise _unreachable(error) from error


def _unreachable(error: Exception) -> AssistantError:
    reason = getattr(error, "reason", error)
    if isinstance(reason, TimeoutError) or "timed out" in str(reason):
        return AssistantError("The service took too long to answer.", 408)
    return AssistantError(f"Could not reach the service ({str(reason)[:90]}). Check the internet.")


def _explain(error: urllib.error.HTTPError, name: str) -> str:
    try:
        detail = json.loads(error.read().decode("utf-8", "replace"))["error"]["message"]
    except (ValueError, KeyError, TypeError, OSError):
        detail = ""
    detail = str(detail)[:160]
    if error.code in (401, 403) or "api key" in detail.lower():
        return f"{name} did not accept the key. Check it in Settings."
    if error.code == 429:
        return f"{name} says the account is out of credit or too busy. {detail}".strip()
    if error.code in (500, 503):
        return f"{name} is busy right now. Try again in a moment."
    if error.code == 404:
        return f"{name} does not know that model. {detail}".strip()
    return f"{name} said no ({error.code}). {detail}".strip()
