"""Messages (sermon notes) and the schedule's own titles and notes."""


def make(client, template="sermon-notes", title="Faith that moves"):
    return client.post("/api/messages", json={"template_id": template, "title": title}).json()


def test_templates_are_offered(client):
    names = {t["id"] for t in client.get("/api/message-templates").json()}
    assert {"sermon-notes", "prayer-points", "three-points", "blank"} <= names


def test_a_message_is_made_from_a_template(client):
    message = make(client)
    assert message["title"] == "Faith that moves"
    assert [s["label"] for s in message["slides"]][:2] == ["Title", "Scripture"]
    assert message["slides"][0]["design"]["shapes"][0]["kind"] == "cross"


def test_a_message_is_not_a_song(client):
    make(client)
    assert client.get("/api/songs").json() == [] or all(
        s["title"] != "Faith that moves" for s in client.get("/api/songs").json()
    )
    assert client.get("/api/search", params={"q": "Faith that moves"}).json() == []
    assert [m["title"] for m in client.get("/api/messages").json()] == ["Faith that moves"]


def test_slides_carry_their_own_look(client):
    message = make(client, "prayer-points")
    detail = client.get(f"/api/songs/{message['id']}").json()
    assert detail["kind"] == "message"
    first = detail["slides"][0]
    assert first["decor"]["background"]["color"] == "#1d0733"
    assert first["decor"]["shapes"]
    # Going live sends the look to the projector.
    client.post("/api/live", json={"action": "goto", "song_id": message["id"], "slide_index": 1})
    state = client.get("/api/live").json()
    assert state["current"]["decor"]["text_color"] == "#e9d7ff"


def test_editing_and_a_blank_slide(client):
    message = make(client, "blank")
    slides = message["slides"]
    slides[0]["lines"] = ["Grace", "is enough"]
    slides.append({"label": "Shapes only", "lines": [], "design": {"shapes": [
        {"kind": "star", "x": 10, "y": 10, "w": 20, "h": 20, "fill": "#ffd36b"},
        {"kind": "nonsense"},
    ]}})
    saved = client.put(f"/api/messages/{message['id']}", json={"title": "Grace", "slides": slides}).json()
    assert saved["title"] == "Grace"
    assert saved["slides"][0]["lines"] == ["Grace", "is enough"]
    assert saved["slides"][1]["lines"] == []  # the invisible line is not shown to the editor
    assert [s["kind"] for s in saved["slides"][1]["design"]["shapes"]] == ["star"]
    detail = client.get(f"/api/songs/{message['id']}").json()
    assert len(detail["slides"]) == 2  # the blank slide still exists


def test_a_picture_that_is_gone_becomes_the_background_colour(client):
    message = make(client, "blank")
    slides = message["slides"]
    slides[0]["design"]["background"] = {"type": "image", "color": "#112233", "media_id": "nothing"}
    client.put(f"/api/messages/{message['id']}", json={"title": "x", "slides": slides})
    background = client.get(f"/api/songs/{message['id']}").json()["slides"][0]["decor"]["background"]
    assert background["type"] == "color" and background["url"] is None


def test_export_and_import(client):
    message = make(client, "prayer-points", "Pray")
    data = client.get(f"/api/messages/{message['id']}/export").json()
    copy = client.post("/api/messages/import", json={"text": __import__("json").dumps(data)}).json()
    assert copy["title"] == "Pray" and len(copy["slides"]) == len(message["slides"])
    assert copy["id"] != message["id"]
    assert client.post("/api/messages/import", json={"text": "{}"}).status_code == 422


def test_a_song_is_not_a_message(client):
    song = client.post("/api/songs", json={"text": "Title: Hymn\n\nA line"}).json()
    assert client.get(f"/api/messages/{song['id']}").status_code == 404


def test_a_schedule_item_has_its_own_title_and_note(client):
    song = client.post("/api/songs", json={"text": "Title: Hymn\n\nA line"}).json()
    setlist = client.post("/api/setlists", json={"name": "Sunday", "service_date": "2026-12-06"}).json()
    items = client.post(f"/api/setlists/{setlist['id']}/items", json={"song_id": song["id"]}).json()["items"]
    item = items[0]["id"]
    changed = client.patch(f"/api/setlist-items/{item}", json={"title": "Opening hymn", "note": "Key of G"}).json()
    assert changed["items"][0]["title"] == "Opening hymn"
    assert changed["items"][0]["note"] == "Key of G"
    assert changed["items"][0]["sung"] is False
    cleared = client.patch(f"/api/setlist-items/{item}", json={"title": ""}).json()
    assert cleared["items"][0]["title"] == "Hymn"
    kept = client.patch(f"/api/setlist-items/{item}", json={"sung": True}).json()
    assert kept["items"][0]["note"] == "Key of G" and kept["items"][0]["sung"] is True


def test_text_boxes_and_the_place_of_the_words_are_kept(client):
    message = make(client, "blank")
    slides = message["slides"]
    slides[0]["design"]["text_box"] = {"x": 10, "y": 20, "w": 50, "h": 30}
    slides[0]["design"]["texts"] = [
        {"id": "a", "text": "Grace", "x": 60, "y": 10, "w": 30, "h": 10, "color": "#ff0000", "size": 80, "align": "left"},
        {"text": 5},
    ]
    saved = client.put(f"/api/messages/{message['id']}", json={"title": "x", "slides": slides}).json()
    design = saved["slides"][0]["design"]
    assert design["text_box"] == {"x": 10, "y": 20, "w": 50, "h": 30}
    assert [t["text"] for t in design["texts"]] == ["Grace"]
    assert design["texts"][0]["color"] == "#ff0000" and design["texts"][0]["align"] == "left"
    decor = client.get(f"/api/songs/{message['id']}").json()["slides"][0]["decor"]
    assert decor["texts"][0]["size"] == 80
