from uuid import uuid4

import pytest

from app.services import studio_edit_agent as agent


def test_edit_plan_keeps_script_and_applies_trim(monkeypatch, tmp_path):
    project = {"chapters": [{"id": str(uuid4()), "title": "Bab asli", "script": "Naskah lama", "seconds": 20}]}
    footage = {"id": str(uuid4()), "name": "hutan.mp4", "note": "hutan saat pagi"}
    monkeypatch.setattr(agent, "inspect_media", lambda *_: [(footage, "video", 6.0)])
    monkeypatch.setattr(agent.studio_production, "llm_settings", lambda **_: {"test": True})

    def inference(prompt, settings, **options):
        assert "trim_start" in prompt and "trim_end" in prompt
        assert "hutan saat pagi" in prompt
        return '{"edits":[{"scene":1,"footage":1,"trim_start":1,"trim_end":3,"transition":"fade"}]}'

    monkeypatch.setattr(agent.studio_auto, "inference", inference)
    result = agent.suggest(tmp_path, project, agent.EditRequest(
        script="Matahari terbit di hutan.", instruction="Pasang footage dan pangkas dari detik 1 sampai 3.",
    ))
    chapter = result["chapters"][0]
    assert chapter["script"] == "Matahari terbit di hutan."
    assert chapter["footage"] == {"id": footage["id"], "name": footage["name"]}
    assert (chapter["trim_start"], chapter["trim_end"], chapter["transition"]) == (1, 3, "fade")
    assert chapter["seconds"] == 2
    assert "1 klip dipangkas" in result["summary"]
    assert project["chapters"][0]["title"] == "Bab asli"


def test_revise_reorders_chapters_and_rejects_invalid_track():
    footage = {"id": str(uuid4()), "name": "footage.mp4"}
    source = [
        {"id": str(uuid4()), "title": "Awal", "script": "", "seconds": 5,
         "footage": footage, "trim_start": 1, "trim_end": 3},
        {"id": str(uuid4()), "title": "Akhir", "script": "", "seconds": 5},
    ]
    plan = agent.Plan(edits=[agent.Beat(scene=2), agent.Beat(scene=1)])
    assert agent.assemble(plan, source, [], from_script=False) == source[::-1]
    reselection = agent.Plan(edits=[agent.Beat(scene=2), agent.Beat(scene=1, footage=1)])
    assert agent.assemble(reselection, source, [(footage, "video", 8)], from_script=False) == source[::-1]
    with pytest.raises(ValueError, match="urutan asli"):
        agent.assemble(plan, source, [], from_script=True)
    media = [({"id": str(uuid4()), "name": "musik.mp3"}, "audio", 10)]
    wrong = agent.Plan(edits=[agent.Beat(scene=1, footage=1)])
    with pytest.raises(ValueError, match="jenis media"):
        agent.assemble(wrong, source, media, from_script=False)
    partial = agent.Plan(edits=[agent.Beat(scene=2, gain=0.5, saturation=0)])
    assert agent.assemble(partial, source, [], from_script=False) == [source[0], {**source[1], "gain": 0.5, "saturation": 0}]
    remove = agent.Plan(edits=[], remove=[1])
    assert agent.assemble(remove, source, [], from_script=False) == source[1:]
