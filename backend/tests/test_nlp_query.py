"""NLP query — topic mapping, violation notes, grounded Gemini phrasing.

The Violation Check chatbot answers questions about rules and, when the
question maps to one, this layout's unresolved violations for that rule plus
the knowledge-base articles linked to it. Gemini may phrase those facts; every
model failure falls back to the deterministic text and says which path
answered.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_nlp_query.py -v
"""

import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.assistant import llm  # noqa: E402
from app.compliance.router import (  # noqa: E402
    _fallback_compliance_reply,
    active_violation_note,
    compliance_answer_facts,
    compliance_citations,
    compliance_context_citations,
    nlp_query,
    rule_query_topic,
)
from app.schemas import NlpChatTurn, NlpQueryRequest  # noqa: E402


@pytest.fixture(autouse=True)
def no_gemini(monkeypatch):
    """Tests never touch the network: Gemini is off unless a test enables it.

    The endpoint checks `available()` before composing, so switching it off is
    enough to keep every endpoint test deterministic.
    """
    monkeypatch.setattr(llm, "available", lambda: False)
    async def fake_inputs(_proj_id, _db):
        r = rule()
        return {
            "project": SimpleNamespace(Proj_Name="Test", Proj_VenueName="Hall", Proj_OccupancyClass="A-1"),
            "width": 20.0, "height": 15.0, "doors": [], "windows": [],
            "columns": [], "partitions": [], "boundary": None, "rules": {r.Frcode_Metric: r},
            "placements": [], "occupancy": 100, "geometry_source": "default", "geometry_limitations": [],
        }
    monkeypatch.setattr("app.compliance.router._load_engine_inputs", fake_inputs)
    monkeypatch.setattr("app.compliance.router._evaluate", lambda _id, _inputs: (
        [{"Frcode_ID": 2, "Vltn_Description": "Aisle between Stage and Table 1 is 0.90m.",
          "Vltn_X": 3.5, "Vltn_Y": 4.0, "Vltn_Severity": "critical"}],
        {"score": 90, "checks": [{"metric": "Aisle_Width_Min", "status": "fail",
                                     "detail": "Aisle between Stage and Table 1 measures 0.90 m.",
                                     "title": "Minimum Aisle Width"}]}))


class TestRuleQueryTopic:
    def test_maps_each_supported_topic(self):
        cases = {
            "What is the minimum aisle width?": "Aisle_Width_Min",
            "May I block the exit corridor?": "Aisle_Width_Min",
            "Is there an obstruction at the door?": "Exit_Clearance_Min",
            "Can a food station sit near the exit?": "Exit_Clearance_Min",
            "How many tao can this room hold?": "Occupant_Load_Factor",
            "How wide must the exit door be?": "Exit_Width_Min",
            "How far can a fire extinguisher be?": "Extinguisher_Spacing_Max",
            "What is the maximum travel distance?": "Travel_Dist_Max",
            "Is this dead end too long?": "DeadEnd_Corridor_Max",
        }
        for query, metric in cases.items():
            assert rule_query_topic(query)[0] == metric, query

    def test_filipino_keywords_work(self):
        assert rule_query_topic("Gaano kalapad ang lapad ng aisle?")[0] == "Aisle_Width_Min"
        assert rule_query_topic("Pwede ba ang pagkain malapit sa labasan?")[0] == "Exit_Clearance_Min"

    def test_is_case_insensitive(self):
        assert rule_query_topic("MINIMUM AISLE")[0] == "Aisle_Width_Min"

    def test_topic_order_decides_overlapping_keywords(self):
        # "exit clearance" mentions both; the clearance topic precedes exit.
        assert rule_query_topic("exit clearance")[0] == "Exit_Clearance_Min"

    def test_unknown_question_has_no_topic(self):
        assert rule_query_topic("What colour should the chairs be?") == (None, "")

    def test_clearance_carries_its_guidance(self):
        metric, extra = rule_query_topic("is anything obstructing the door?")
        assert metric == "Exit_Clearance_Min"
        assert "free of furniture" in extra

    def test_extinguisher_answer_states_the_limitation(self):
        _metric, extra = rule_query_topic("extinguisher spacing")
        assert "hazard class" in extra
        assert "never reported as fully verified" in extra


class TestActiveViolationNote:
    @staticmethod
    def violation(description, resolved=False):
        return SimpleNamespace(Vltn_ResolvedFlag=resolved, Vltn_Description=description)

    def test_empty_input_is_an_empty_note(self):
        assert active_violation_note([]) == ""
        assert active_violation_note(None) == ""

    def test_single_active_violation_is_named(self):
        note = active_violation_note([self.violation("Aisle is 0.90m wide.")])
        assert "1 active violation" in note
        assert "Aisle is 0.90m wide." in note

    def test_resolved_violations_are_excluded(self):
        note = active_violation_note([
            self.violation("Resolved one.", resolved=True),
            self.violation("Live one."),
        ])
        assert "1 active violation" in note
        assert "Resolved one." not in note

    def test_lists_the_first_three_and_counts_the_rest(self):
        note = active_violation_note([
            self.violation("One."),
            self.violation("Two."),
            self.violation("Three."),
            self.violation("Four."),
            self.violation("Five."),
        ])
        assert "5 active violations" in note
        assert "One." in note and "Three." in note
        assert "Four." not in note
        assert "+2 more" in note

    def test_a_missing_description_still_reads_as_a_sentence(self):
        note = active_violation_note([self.violation(None)])
        assert note.endswith(".")
        assert "—" not in note


def rule():
    return SimpleNamespace(
        Frcode_ID=2,
        Frcode_Metric="Aisle_Width_Min",
        Frcode_Title="Minimum Aisle Width",
        Frcode_Value=1.12,
        Frcode_Unit="meters",
        Frcode_Operator=">=",
        Frcode_Section="RIRR 2019 Rule 10",
        Frcode_Description="Minimum corridor width.",
        Frcode_Version=3,
        Frcode_ComplianceLevel="mandatory",
        Frcode_OccupancyClass=None,
    )


def article(title="Minimum Aisle Width", metric="Aisle_Width_Min"):
    return SimpleNamespace(
        FrcA_Title=title,
        FrcA_Section="RA 9514 § 10.2.3",
        FrcA_PlainText="Aisles shall be not less than 1.2 meters in width. " * 40,
        FrcA_Why="Aisles are how a crowd leaves.",
        FrcA_HowChecked="VenFlo measures the gap between neighbouring tables.",
        FrcA_Verification="confirmed",
        FrcA_Metric=metric,
        FrcA_SourceUrl="https://bfp.gov.ph",
        Frcode_ID=2,
    )


def violation(description="Aisle between 'Stage' and 'Table 1' is 0.90m.", resolved=False):
    return SimpleNamespace(
        Vltn_Severity="critical",
        Vltn_Description=description,
        Vltn_ResolvedFlag=resolved,
        Vltn_X=3.5,
        Vltn_Y=4.0,
    )


class TestComplianceFacts:
    def test_carries_the_rule_articles_and_violations(self):
        facts = compliance_answer_facts(rule(), [article()], [violation()], "why?")

        assert facts["rule"]["value"] == 1.12
        assert facts["rule"]["section"] == "RIRR 2019 Rule 10"
        assert facts["knowledge_base"][0]["title"] == "Minimum Aisle Width"
        assert len(facts["knowledge_base"][0]["plain_text"]) <= 600
        assert facts["current_violations"][0]["x_m"] == 3.5

    def test_caps_articles_and_violations(self):
        facts = compliance_answer_facts(
            rule(),
            [article(f"Article {i}") for i in range(5)],
            [violation(f"Violation {i}") for i in range(9)],
            "why?",
        )
        assert len(facts["knowledge_base"]) == 3
        assert len(facts["current_violations"]) == 5


class TestCitations:
    def test_broad_unrelated_answer_has_no_rule_citation(self):
        citations = compliance_context_citations(
            "The aisle furniture has a blue finish.", {"rules": {"Aisle_Width_Min": rule()}},
            [], preferred_metric="Aisle_Width_Min")
        assert citations == []

    def test_rule_comes_first_and_articles_follow(self):
        citations = compliance_citations(rule(), [article(title="Aisle Width — Plain Language")])
        assert citations[0]["title"] == "Minimum Aisle Width"
        assert citations[0]["value"] == 1.12
        assert citations[1]["section"] == "RA 9514 § 10.2.3"

    def test_duplicate_titles_and_sections_are_collapsed(self):
        citations = compliance_citations(rule(), [article(title="Minimum Aisle Width")])
        assert len(citations) == 1

    def test_citations_carry_the_ids_their_provision_is_opened_by(self):
        articles = [SimpleNamespace(**{**vars(article(title="Aisle Width Debated in Committee")), "FrcA_ID": 41})]
        citations = compliance_citations(rule(), articles)

        assert citations[0]["rule_id"] == 2
        assert citations[0].get("article_id") is None
        assert citations[1]["article_id"] == 41
        assert citations[1]["rule_id"] == 2


class FakeResult:
    def __init__(self, rows):
        self._rows = rows

    def scalar_one_or_none(self):
        return self._rows[0] if self._rows else None

    def scalars(self):
        return self

    def all(self):
        return self._rows


class FakeDB:
    """Returns queued results in query order."""

    def __init__(self, *results):
        self._queue = list(results)

    async def execute(self, _query):
        return FakeResult(self._queue.pop(0))


def run_query(query, *, violations=None, articles=None, history=None):
    db = FakeDB([SimpleNamespace(Proj_OccupancyClass="A-1")], [rule()],
                violations or [], articles or [])
    return asyncio.run(nlp_query(
        7,
        body=NlpQueryRequest(query=query, history=history or []),
        current_user=SimpleNamespace(User_ID=1, User_Type="admin"),
        db=db,
    ))


class TestEndpointDeterministic:
    def test_current_critical_violations_exclude_warnings_and_skip_gemini(self, monkeypatch):
        monkeypatch.setattr(llm, "available", lambda: True)
        async def should_not_compose(*_args, **_kwargs):
            raise AssertionError("A live severity list must not be replaced by Gemini")
        monkeypatch.setattr(llm, "compose_compliance_answer", should_not_compose)
        monkeypatch.setattr("app.compliance.router._evaluate", lambda _id, _inputs: (
            [{"Frcode_ID": 2, "Vltn_Severity": "critical", "Vltn_Description": "Stage aisle is 0.90 m."},
             {"Frcode_ID": 2, "Vltn_Severity": "warning", "Vltn_Description": "Door needs verification."},
             {"Frcode_ID": 2, "Vltn_Severity": "critical", "Vltn_Description": "Table aisle is 0.82 m."}],
            {"score": 70, "checks": []}))
        response = run_query("what are my current violations that are critical")
        assert "2 critical violations" in response.response
        assert "Stage aisle is 0.90 m." in response.response
        assert "Table aisle is 0.82 m." in response.response
        assert "Door needs verification" not in response.response
        assert response.answer_source == "rules"
        assert response.citations[0].metric == "Aisle_Width_Min"

    def test_current_warnings_do_not_include_critical_findings(self):
        response = run_query("what warnings do I have?")
        assert "no warnings" in response.response
        assert "Aisle between Stage" not in response.response

    def test_warning_list_keeps_its_own_severity(self, monkeypatch):
        monkeypatch.setattr("app.compliance.router._evaluate", lambda _id, _inputs: (
            [{"Frcode_ID": 2, "Vltn_Severity": "critical", "Vltn_Description": "Blocked aisle."},
             {"Frcode_ID": 2, "Vltn_Severity": "warning", "Vltn_Description": "Exit needs verification."}],
            {"score": 80, "checks": []}))
        response = run_query("what warnings do I have?")
        assert "1 warnings" not in response.response
        assert "Exit needs verification." in response.response
        assert "Blocked aisle." not in response.response

    def test_critical_aisle_request_stays_on_aisle_rule(self, monkeypatch):
        monkeypatch.setattr("app.compliance.router._evaluate", lambda _id, _inputs: (
            [{"Frcode_ID": 2, "Vltn_Severity": "critical", "Vltn_Description": "Aisle at Stage is 0.90 m."},
             {"Frcode_ID": 99, "Vltn_Severity": "critical", "Vltn_Description": "Another rule failed."}],
            {"score": 70, "checks": []}))
        response = run_query("what are my current critical aisle violations?")
        assert "Aisle at Stage" in response.response
        assert "Another rule failed" not in response.response

    def test_why_question_still_explains_a_specific_finding(self):
        response = run_query("why is my aisle flagged?")
        assert "1.12 meters" in response.response
        assert "0.90" in response.response

    def test_greeting_is_conversational_and_uncited(self):
        response = run_query("Kumusta")
        assert "Kumusta" in response.response
        assert response.citations == []

    def test_follow_up_uses_recent_user_topic(self):
        response = run_query("Why was it flagged?", history=[
            NlpChatTurn(role="user", content="What about my aisle?"),
            NlpChatTurn(role="assistant", content="The aisle was checked."),
        ])
        assert "aisle" in response.response.lower()
        assert response.citations[0].metric == "Aisle_Width_Min"

    def test_filipino_question_uses_filipino_fallback(self):
        response = run_query("Bakit flagged ang aisle?", violations=[violation()])
        assert "Paunang pagsusuri" in response.response
        assert "0.90" in response.response

    def test_missing_measurement_is_named(self):
        answer, citations = _fallback_compliance_reply(
            "What is the aisle width?", "Aisle_Width_Min",
            {"Aisle_Width_Min": rule()}, [], {"checks": []})
        assert "don't have a measured result" in answer
        assert citations[0]["metric"] == "Aisle_Width_Min"

    def test_exit_design_benchmark_is_separate_from_statutory_text(self):
        exit_rule = rule()
        exit_rule.Frcode_Metric = "Exit_Width_Min"
        exit_rule.Frcode_Title = "Minimum Exit Width"
        exit_rule.Frcode_Value = 0.915
        exit_rule.Frcode_Description = (
            "Minimum statutory clear door opening shall be not less than 0.71 meters. "
            "The standard egress door width is 0.915 meters, enforced as a design recommendation.")
        answer, _ = _fallback_compliance_reply(
            "How wide is the exit?", "Exit_Width_Min", {"Exit_Width_Min": exit_rule},
            [], {"checks": []})
        assert "VenFlo design benchmark: Minimum Exit Width uses 0.915" in answer
        assert "RA 9514 requirement: Minimum statutory clear door opening" in answer

    def test_ambiguous_other_exit_asks_for_one_detail(self):
        response = run_query("What about the other exit?", violations=[])
        assert "Which exit" in response.response
        assert response.citations == []

    def test_other_exit_uses_two_recorded_doors_and_prior_location(self):
        answer, citations = _fallback_compliance_reply(
            "What about the other exit?", "Exit_Width_Min",
            {"Exit_Width_Min": rule()}, [], {"checks": []},
            {"doors": [{"id": "west-exit", "wall": "left", "width": 0.9},
                       {"id": "east-exit", "wall": "right", "width": 1.1}]},
            [NlpChatTurn(role="user", content="How wide is the left exit?")])
        assert "right wall" in answer
        assert "1.1 m" in answer
        assert citations == []

    def test_broad_layout_question_summarizes_live_checks(self):
        response = run_query("How is my layout?")
        assert "preliminary" in response.response
        assert "Minimum Aisle Width" in response.response
        assert response.citations == []

    def test_matched_rule_appends_violations_and_citations(self):
        response = run_query("why is my aisle failing?", violations=[violation()])
        body = response.response
        assert "1.12 meters" in body
        assert "0.90m" in body
        assert response.answer_source == "rules"
        assert response.citations[0].metric == "Aisle_Width_Min"
        assert any("0.90" in item for item in response.checked_measurements)

    def test_articles_are_cited_even_when_gemini_is_off(self):
        response = run_query("minimum aisle width",
                             articles=[article(title="Aisle Width — Plain Language")])
        assert response.answer_source == "rules"
        assert response.citations[0].section == "RIRR 2019 Rule 10"

    def test_an_unknown_question_never_queries_further(self):
        # Only two results are queued; a third query would raise IndexError.
        db = FakeDB([SimpleNamespace(Proj_OccupancyClass="A-1")], [rule()])
        response = asyncio.run(nlp_query(
            7,
            body=NlpQueryRequest(query="what colour are the chairs?"),
            current_user=SimpleNamespace(User_ID=1, User_Type="admin"),
            db=db,
        ))
        assert "Which part" in response.response
        assert response.answer_source == "rules"
        assert response.citations == []


class TestEndpointGemini:
    @pytest.fixture(autouse=True)
    def mock_engine_inputs(self, monkeypatch):
        async def fake_inputs(proj_id, db):
            r = rule()
            return {
                "project": SimpleNamespace(Proj_Name="Test", Proj_VenueName="Hall", Proj_OccupancyClass="A-1", Proj_Occupancy=100),
                "width": 20.0, "height": 15.0, "doors": [{"width": 1.2, "wall": "bottom", "type": "exit"}], "windows": [],
                "columns": [], "partitions": [], "boundary": None, "rules": {r.Frcode_Metric: r},
                "placements": [], "occupancy": 100, "geometry_source": "default", "geometry_limitations": [],
            }
        async def fake_articles(query, history, db):
            return [article()]
        monkeypatch.setattr("app.compliance.router._load_engine_inputs", fake_inputs)
        monkeypatch.setattr("app.compliance.router._relevant_compliance_articles", fake_articles)

    def test_phrased_answer_replaces_the_text_and_records_pointers(self, monkeypatch):
        captured = {}
        monkeypatch.setattr(llm, "available", lambda: True)

        async def fake_compose(question, facts, history=None):
            captured["question"] = question
            captured["facts"] = facts
            captured["history"] = history
            return "Aisles must stay at least 1.12 m wide under RIRR 2019 Rule 10."

        monkeypatch.setattr(llm, "compose_compliance_answer", fake_compose)
        response = run_query(
            "why is my aisle failing?",
            violations=[violation()],
            articles=[article()],
            history=[NlpChatTurn(role="user", content="prior question")],
        )

        assert response.response.startswith("Aisles must stay")
        assert response.answer_source == "gemini"
        assert captured["facts"]["knowledge_base"][0]["title"] == "Minimum Aisle Width"
        assert captured["facts"]["current_violations"][0]["x_m"] == 3.5
        assert captured["history"] == [{"role": "user", "content": "prior question"}]
        assert response.citations[0].title == "Minimum Aisle Width"
        assert response.citations[0].rule_id == 2

    def test_a_model_failure_falls_back_to_the_rule_text(self, monkeypatch):
        monkeypatch.setattr(llm, "available", lambda: True)

        async def no_answer(*_args, **_kwargs):
            return None

        monkeypatch.setattr(llm, "compose_compliance_answer", no_answer)
        response = run_query("minimum aisle width")

        assert response.answer_source == "rules"
        assert "1.12 meters" in response.response

    def test_unsupported_model_number_falls_back(self, monkeypatch):
        monkeypatch.setattr(llm, "available", lambda: True)
        async def invent(*_args, **_kwargs):
            return "This aisle measures 999 m."
        monkeypatch.setattr(llm, "compose_compliance_answer", invent)
        response = run_query("aisle width")
        assert response.answer_source == "rules"
        assert "999" not in response.response

    def test_model_approval_claim_falls_back(self, monkeypatch):
        monkeypatch.setattr(llm, "available", lambda: True)
        async def invent(*_args, **_kwargs):
            return "This layout is BFP-approved."
        monkeypatch.setattr(llm, "compose_compliance_answer", invent)
        response = run_query("aisle width")
        assert response.answer_source == "rules"
        assert "BFP-approved" not in response.response


class TestComposeComplianceAnswer:
    def test_prompt_keeps_live_violations_ahead_of_crowded_layout(self):
        facts = {
            "project": {"name": "Crowded Hall"},
            "layout": {"width_m": 30, "height_m": 28, "floor_area_sqm": 840,
                       "placements": [{"label": f"Table {i}", "notes": "x" * 400}
                                      for i in range(60)]},
            "current_compliance": {"score": 70, "checks": [],
                                   "active_violations": [{"severity": "critical",
                                                          "description": "Aisle at Stage measures 0.82 m."}]},
        }
        packed = llm._compliance_prompt_facts(facts)
        parsed = json.loads(packed)
        assert len(packed) <= 18000
        assert parsed["current_compliance"]["active_violations"][0]["description"] == "Aisle at Stage measures 0.82 m."
        assert parsed["layout_dimensions"]["floor_area_sqm"] == 840

    def test_no_usable_key_returns_none(self, monkeypatch):
        monkeypatch.setattr(llm.settings, "GEMINI_API_KEY", "")
        assert asyncio.run(llm.compose_compliance_answer("q", {})) is None

    def test_transport_error_returns_none(self, monkeypatch):
        monkeypatch.setattr(llm, "available", lambda: True)

        async def boom(*_args, **_kwargs):
            raise httpx.ConnectError("down")

        monkeypatch.setattr(llm, "_call", boom)
        assert asyncio.run(llm.compose_compliance_answer("q", {})) is None
