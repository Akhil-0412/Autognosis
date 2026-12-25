from agent import _is_rate_limit, _TriageCard, _TriageCause, _conversation, _system_prompt, _to_triage
from schemas import AnalyzeRequest


def _request(**overrides) -> AnalyzeRequest:
    body = {
        "query": "Engine light is flashing, code P0303",
        "vehicle": {"year": 2021, "make": "BMW", "model": "330i", "mileage": 89102},
        "service_records": [
            {
                "date": "2025-03-02",
                "mileage": 80000,
                "garage": "Southside Motors",
                "work": "Replaced ignition coil 3",
                "parts": [{"name": "Ignition coil", "warranty": "12 months"}],
            }
        ],
    }
    body.update(overrides)
    return AnalyzeRequest.model_validate(body)


def test_prompt_carries_vehicle_history_and_market():
    prompt = _system_prompt(_request(), can_research=True)
    assert "2021 BMW 330i, odometer 89,102 miles." in prompt
    assert "Replaced ignition coil 3" in prompt
    assert "Ignition coil (warranty 12 months)" in prompt
    assert "Quote costs in GBP" in prompt
    assert "DVSA" in prompt


def test_prompt_converts_odometer_for_km_owners_and_drops_research_when_unavailable():
    req = _request(preferences={"market": "eu", "distance_unit": "km"}, service_records=[])
    prompt = _system_prompt(req, can_research=False)
    assert "odometer 143,396 km" in prompt
    assert "Quote costs in EUR and distances in kilometres" in prompt
    assert "No service records on file." in prompt
    assert "Web research is unavailable" in prompt


def test_conversation_keeps_only_recent_turns_then_the_question():
    history = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"turn {i}"} for i in range(30)]
    messages = _conversation(_request(history=history))
    assert len(messages) == 13
    assert messages[0].content == "turn 18"
    assert messages[-1].content == "Engine light is flashing, code P0303"


def _card(**overrides) -> _TriageCard:
    body = {
        "severity": "urgent",
        "summary": "Cylinder 3 misfire from a failing coil.",
        "safe_to_drive": "caution",
        "likely_causes": [_TriageCause(name="**Coil 3**", likelihood="high")],
        "systems": ["Ignition", " "],
        "cost_low": 220,
        "cost_high": 60,
        "next_steps": ["Swap coil 3 with coil 2."],
    }
    body.update(overrides)
    return _TriageCard(**body)


def test_triage_is_cleaned_and_codes_come_from_the_text():
    triage = _to_triage(_card(), _request(), "Swap the coils. If it moves to P0302 the coil is bad.")
    assert triage.severity == "urgent"
    assert triage.safe_to_drive == "caution"
    assert triage.summary == "Cylinder 3 misfire from a failing coil"
    assert triage.likely_causes[0].name == "Coil 3"
    assert triage.systems == ["Ignition"]
    assert (triage.cost_low, triage.cost_high) == (60, 220)
    assert triage.fault_codes == ["P0303", "P0302"]
    assert triage.next_steps == ["Swap coil 3 with coil 2"]


def test_a_stop_severity_fault_is_never_safe_to_drive():
    triage = _to_triage(_card(severity="stop", safe_to_drive="yes"), _request(), "reply")
    assert triage.safe_to_drive == "no"


def test_the_strict_schema_requires_every_field():
    from langchain_core.utils.function_calling import convert_to_json_schema

    from agent import _FollowUps

    schema = convert_to_json_schema(_FollowUps, strict=True)
    assert set(schema["required"]) == set(schema["properties"])


def test_is_rate_limit_prefers_status_code():
    class E(Exception):
        status_code = 500

    class R(Exception):
        status_code = 429

    assert not _is_rate_limit(E("upstream 429 mentioned"))
    assert _is_rate_limit(R("boom"))
    assert _is_rate_limit(Exception("Rate limit reached"))
