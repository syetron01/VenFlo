"""NLP query — topic mapping, violation notes, grounded Gemini phrasing.

The Violation Check chatbot answers questions about rules and, when the
question maps to one, this layout's unresolved violations for that rule plus
the knowledge-base articles linked to it. Gemini may phrase those facts; every
model failure falls back to the deterministic text and says which path
answered.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_nlp_query.py -v
"""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.assistant import llm  # noqa: E402
from app.compliance.router import (  # noqa: E402
    active_violation_note,
    compliance_answer_facts,
    compliance_citations,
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
    def test_rule_comes_first_and_articles_follow(self):
        citations = compliance_citations(rule(), [article(title="Aisle Width — Plain Language")])
        assert citations[0]["title"] == "Minimum Aisle Width"
        assert citations[0]["value"] == 1.12
        assert citations[1]["section"] == "RA 9514 § 10.2.3"

    def test_duplicate_titles_and_sections_are_collapsed(self):
        citations = compliance_citations(rule(), [article(title="Minimum Aisle Width")])
        assert len(citations) == 1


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
        current_user=SimpleNamespace(User_ID=1),
        db=db,
    ))


class TestEndpointDeterministic:
    def test_matched_rule_appends_violations_and_citations(self):
        response = run_query("why is my aisle failing?", violations=[violation()])
        body = response.response
        assert "Enforced threshold: 1.12" in body
        assert "1 active violation" in body
        assert response.answer_source == "rules"
        assert response.citations[0].metric == "Aisle_Width_Min"

    def test_articles_are_cited_even_when_gemini_is_off(self):
        response = run_query("minimum aisle width",
                             articles=[article(title="Aisle Width — Plain Language")])
        assert response.answer_source == "rules"
        assert any(c.section == "RA 9514 § 10.2.3" for c in response.citations)

    def test_an_unknown_question_never_queries_further(self):
        # Only two results are queued; a third query would raise IndexError.
        db = FakeDB([SimpleNamespace(Proj_OccupancyClass="A-1")], [rule()])
        response = asyncio.run(nlp_query(
            7,
            body=NlpQueryRequest(query="what colour are the chairs?"),
            current_user=SimpleNamespace(User_ID=1),
            db=db,
        ))
        assert "I do not have a specific rule matching your query" in response.response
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

    def test_a_model_failure_falls_back_to_the_rule_text(self, monkeypatch):
        monkeypatch.setattr(llm, "available", lambda: True)

        async def no_answer(*_args, **_kwargs):
            return None

        monkeypatch.setattr(llm, "compose_compliance_answer", no_answer)
        response = run_query("minimum aisle width")

        assert response.answer_source == "rules"
        assert "Enforced threshold: 1.12" in response.response


class TestComposeComplianceAnswer:
    def test_no_usable_key_returns_none(self, monkeypatch):
        monkeypatch.setattr(llm.settings, "GEMINI_API_KEY", "")
        assert asyncio.run(llm.compose_compliance_answer("q", {})) is None

    def test_transport_error_returns_none(self, monkeypatch):
        monkeypatch.setattr(llm, "available", lambda: True)

        async def boom(*_args, **_kwargs):
            raise httpx.ConnectError("down")

        monkeypatch.setattr(llm, "_call", boom)
        assert asyncio.run(llm.compose_compliance_answer("q", {})) is None
