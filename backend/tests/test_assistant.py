"""The AI assistant: answers shaped for slides, with a pretend AI service."""

import io
import json
import urllib.error

from app.assistant import Assistant, AssistantError


def sse(*words):
    lines = [f'data: {json.dumps({"choices": [{"delta": {"content": w}}]})}\n'.encode() for w in words]
    lines.append(b"data: [DONE]\n")
    return lines


class Reply(list):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def make(settings, opener):
    return Assistant(lambda key: settings.get(key), opener)


def test_the_answer_comes_a_few_words_at_a_time():
    seen = {}

    def opener(request):
        seen["body"] = json.loads(request.data)
        seen["auth"] = request.headers["Authorization"]
        return Reply(sse("Lord, ", "heal ", "us"))

    ai = make({"ai_key": "sk-abc", "ai_provider": "openai", "ai_model": ""}, opener)
    assert "".join(ai.stream("prayer", "healing")) == "Lord, heal us"
    assert seen["auth"] == "Bearer sk-abc"
    system = seen["body"]["messages"][0]["content"]
    assert seen["body"]["model"] == "gpt-4o-mini"
    assert "prayer points" in system and "blank line" in system
    assert seen["body"]["stream"] is True and seen["body"]["messages"][-1]["content"] == "healing"


def test_each_mode_has_its_own_instructions_and_unknown_ones_are_free_questions():
    ai = make({}, None)
    prayer = ai.messages("prayer", "x", [])[0]
    scripture = ai.messages("scripture", "x", [])[0]
    assert prayer != scripture and "King James" in scripture
    assert ai.messages("nonsense", "x", [])[0] == ai.messages("ask", "x", [])[0]


def test_history_is_trimmed_and_only_real_turns_are_kept():
    history = [{"role": "system", "content": "evil"}, {"role": "user", "content": "a"}] * 10
    _, sent = make({}, None).messages("ask", "now", history)
    assert all(m["role"] != "system" for m in sent)
    assert len(sent) <= 1 + 8 and sent[-1]["content"] == "now"


def test_no_key_and_bad_key_are_explained():
    ai = make({"ai_key": ""}, None)
    assert not ai.ready
    try:
        list(ai.stream("ask", "hi"))
    except AssistantError as error:
        assert "key" in str(error)

    def refuse(request):
        raise urllib.error.HTTPError("u", 401, "no", {}, io.BytesIO(b"{}"))

    try:
        list(make({"ai_key": "k"}, refuse).stream("ask", "hi"))
    except AssistantError as error:
        assert "key" in str(error)
    else:
        raise AssertionError("expected an error")


def test_the_network_being_down_is_explained():
    def down(request):
        raise urllib.error.URLError("no")

    try:
        list(make({"ai_key": "k"}, down).stream("ask", "hi"))
    except AssistantError as error:
        assert "internet" in str(error)


def use(client, opener):
    services = client.app.state.services
    services.assistant._open = opener
    return services


def test_status_never_reveals_the_key(client):
    assert client.get("/api/assistant/status").json()["ready"] is False
    client.patch("/api/settings", json={"ai_key": "sk-secret_1.x"})
    status = client.get("/api/assistant/status")
    assert status.json()["ready"] is True and "sk-secret" not in status.text
    assert {m["id"] for m in status.json()["modes"]} >= {"ask", "prayer", "scripture", "songs"}
    assert client.patch("/api/settings", json={"ai_key": "bad key!"}).status_code == 422


def test_asking_streams_the_text(client):
    client.patch("/api/settings", json={"ai_key": "sk-1", "ai_provider": "openai"})
    use(client, lambda request: Reply(sse("Amen", ".")))
    response = client.post("/api/assistant", json={"mode": "prayer", "prompt": "peace"})
    assert response.status_code == 200 and response.text == "Amen."


def test_asking_without_a_key_or_with_a_wrong_one_is_a_clear_error(client):
    assert client.post("/api/assistant", json={"prompt": "hi"}).status_code == 400
    client.patch("/api/settings", json={"ai_key": "sk-1"})

    def refuse(request):
        raise urllib.error.HTTPError("u", 401, "no", {}, io.BytesIO(b"{}"))

    use(client, refuse)
    response = client.post("/api/assistant", json={"prompt": "hi"})
    assert response.status_code == 502 and "key" in response.json()["detail"].lower()


def test_inserting_makes_a_presentation_that_can_be_shown(client):
    made = client.post(
        "/api/assistant/insert",
        json={"title": "Prayer", "slides": [["Healing", "Lord, heal us"], ["", "Amen"]]},
    )
    assert made.status_code == 201
    detail = made.json()
    assert detail["title"] == "Prayer" and len(detail["slides"]) == 2
    assert detail["slides"][0]["lines"] == ["Healing", "Lord, heal us"]
    assert detail["slides"][0]["design"]["background"]["type"] == "color"
    assert any(m["id"] == detail["id"] for m in client.get("/api/messages").json())


def test_inserting_into_a_presentation_adds_slides_at_the_end(client):
    first = client.post("/api/assistant/insert", json={"slides": [["One"]]}).json()
    more = client.post("/api/assistant/insert", json={"slides": [["Two"], ["Three"]], "into": first["id"]})
    assert more.status_code == 201 and more.json()["id"] == first["id"]
    assert [s["lines"] for s in more.json()["slides"]] == [["One"], ["Two"], ["Three"]]


def test_inserting_nothing_or_into_a_missing_presentation_is_refused(client):
    assert client.post("/api/assistant/insert", json={"slides": [[" "]]}).status_code == 400
    assert client.post("/api/assistant/insert", json={"slides": [["x"]], "into": "nope"}).status_code == 404


def test_gemini_is_asked_in_its_own_way_and_read_back():
    seen = {}

    def opener(request):
        if request.full_url.endswith("pageSize=200"):
            listed = {"models": [
                {"name": "models/gemini-2.5-pro", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/embedding-001", "supportedGenerationMethods": ["embedContent"]},
            ]}
            return Reply([json.dumps(listed).encode()])
        seen["url"] = request.full_url
        seen["key"] = request.headers["X-goog-api-key"]
        seen["body"] = json.loads(request.data)
        part = {"candidates": [{"content": {"parts": [{"text": "Peace"}]}}]}
        return Reply([f"data: {json.dumps(part)}\n".encode()])

    ai = make({"ai_key": "AQ.abc-1", "ai_provider": "gemini", "ai_model": ""}, opener)
    assert "".join(ai.stream("ask", "hi", [{"role": "assistant", "content": "before"}])) == "Peace"
    assert "gemini-3.5-flash-lite:streamGenerateContent" in seen["url"] and seen["key"] == "AQ.abc-1"
    assert seen["body"]["contents"][0]["role"] == "model" and seen["body"]["systemInstruction"]


def test_anthropic_is_asked_in_its_own_way_and_read_back():
    seen = {}

    def opener(request):
        seen["headers"] = {k.lower(): v for k, v in request.header_items()}
        seen["body"] = json.loads(request.data)
        lines = [
            b'data: {"type":"message_start"}\n',
            b'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Amen"}}\n',
        ]
        return Reply(lines)

    ai = make({"ai_key": "sk-ant-1", "ai_provider": "anthropic", "ai_model": ""}, opener)
    assert "".join(ai.stream("ask", "hi")) == "Amen"
    assert seen["headers"]["x-api-key"] == "sk-ant-1" and "system" in seen["body"]


def test_checking_a_key_says_whether_it_works(client):
    use(client, lambda request: Reply(sse("OK")))
    good = client.post("/api/assistant/check", json={"provider": "gemini", "key": "AQ.x", "model": ""})
    assert good.json()["ok"] is True

    def refuse(request):
        raise urllib.error.HTTPError("u", 400, "bad", {}, io.BytesIO(b'{"error":{"message":"API key not valid"}}'))

    use(client, refuse)
    bad = client.post("/api/assistant/check", json={"provider": "gemini", "key": "AQ.x", "model": ""}).json()
    assert bad["ok"] is False and "key" in bad["message"]
    assert client.post("/api/assistant/check", json={"provider": "nope", "key": "k"}).json()["ok"] is False
    assert client.post("/api/assistant/check", json={"provider": "openai", "key": ""}).json()["ok"] is False


def test_the_service_can_be_chosen(client):
    assert client.patch("/api/settings", json={"ai_provider": "gemini"}).status_code == 200
    assert client.get("/api/assistant/status").json()["provider"] == "gemini"
    assert client.patch("/api/settings", json={"ai_provider": "mystery"}).status_code == 422


def test_a_google_model_that_is_closed_to_the_account_is_skipped():
    tried = []

    def opener(request):
        if request.full_url.endswith("pageSize=200"):
            listed = {"models": [
                {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]},
            ]}
            return Reply([json.dumps(listed).encode()])
        tried.append(request.full_url)
        if "3.5" in request.full_url:
            raise urllib.error.HTTPError("u", 404, "no", {}, io.BytesIO(b'{"error":{"message":"gone"}}'))
        part = {"candidates": [{"content": {"parts": [{"text": "Yes"}]}}]}
        return Reply([f"data: {json.dumps(part)}\n".encode()])

    ai = make({"ai_key": "AQ.k", "ai_provider": "gemini", "ai_model": ""}, opener)
    assert "".join(ai.stream("ask", "hi")) == "Yes"
    assert len(tried) == 2 and "gemini-2.5-flash" in tried[1]
    list(ai.stream("ask", "again"))  # the one that worked is remembered
    assert len(tried) == 3 and "gemini-2.5-flash" in tried[2]


def test_a_busy_or_picky_google_model_is_skipped_too():
    def opener(request):
        if request.full_url.endswith("pageSize=200"):
            listed = {"models": [
                {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-3-flash", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]},
            ]}
            return Reply([json.dumps(listed).encode()])
        code = 400 if "3.5" in request.full_url else 503 if "3-flash" in request.full_url else 0
        if code:
            raise urllib.error.HTTPError("u", code, "x", {}, io.BytesIO(b"{}"))
        body = json.loads(request.data)
        assert body["generationConfig"]["thinkingConfig"] == {"thinkingBudget": 0}
        part = {"candidates": [{"content": {"parts": [{"text": "Fine"}]}}]}
        return Reply([f"data: {json.dumps(part)}\n".encode()])

    ai = make({"ai_key": "AQ.k", "ai_provider": "gemini", "ai_model": ""}, opener)
    assert "".join(ai.stream("ask", "hi")) == "Fine"


def test_newer_google_models_answer_without_thinking_first_and_fall_back_if_refused():
    seen = []

    def opener(request):
        body = json.loads(request.data)
        seen.append(body["generationConfig"].get("thinkingConfig"))
        if len(seen) == 1:
            raise urllib.error.HTTPError("u", 400, "x", {}, io.BytesIO(b"{}"))
        part = {"candidates": [{"content": {"parts": [{"text": "Ok"}]}}]}
        return Reply([f"data: {json.dumps(part)}\n".encode()])

    ai = make({"ai_key": "k", "ai_provider": "gemini", "ai_model": "gemini-3-flash"}, opener)
    assert "".join(ai.stream("ask", "hi")) == "Ok"
    assert seen == [{"thinkingLevel": "minimal"}, None]
    list(ai.stream("ask", "again"))  # it does not try the refused setting again
    assert seen[-1] is None


def test_newer_google_models_get_no_old_thinking_switch():
    from app.assistant import build_request

    body = json.loads(build_request("gemini", "k", "gemini-3.5-flash-lite", "s", [{"role": "user", "content": "x"}], 100).data)
    assert "thinkingBudget" not in str(body["generationConfig"])


def test_the_ai_is_told_never_to_make_up_song_words():
    system, _ = make({}, None).messages("ask", "x", [])
    assert "Never write out the words of any song" in system


def test_the_model_that_answered_is_remembered_across_restarts():
    store = {"ai_key": "AQ.abcdefghij", "ai_provider": "gemini", "ai_model": "", "ai_model_found": ""}
    urls = []

    def opener(request):
        if request.full_url.endswith("pageSize=200"):
            listed = {"models": [{"name": "models/gemini-3-flash", "supportedGenerationMethods": ["generateContent"]}]}
            return Reply([json.dumps(listed).encode()])
        urls.append(request.full_url)
        part = {"candidates": [{"content": {"parts": [{"text": "Hi"}]}}]}
        return Reply([f"data: {json.dumps(part)}\n".encode()])

    first = Assistant(store.get, opener, store.__setitem__)
    list(first.stream("ask", "hi"))
    assert store["ai_model_found"].endswith("|gemini-3-flash")
    seen = []
    second = Assistant(store.get, lambda r: (seen.append(r.full_url), opener(r))[1], store.__setitem__)
    list(second.stream("ask", "hi"))  # a new start: no model list needed
    assert not any(u.endswith("pageSize=200") for u in seen)
