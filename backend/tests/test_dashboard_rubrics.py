"""Tenant isolation, compulsory defaults, and blind reviewer anonymity for rubrics."""

from datetime import date
from types import SimpleNamespace

import pytest

from app.services.student_rubrics_service import (
    DEFAULT_CRITERIA, StudentRubricsService, _band, _normalized_score, _payload_scores,
)


def test_standard_rubric_is_complete_and_weights_sum_to_100():
    assert len(DEFAULT_CRITERIA) == 5
    assert sum(item["weight_pct"] for item in DEFAULT_CRITERIA) == 100
    assert all(item["criterion_key"] and item["criterion_name"] and item["description"] for item in DEFAULT_CRITERIA)


def test_score_normalization_and_achievement_bands():
    assert _normalized_score(8, 0, 10) == 80
    assert _normalized_score(10, 0, 10) == 100
    assert _normalized_score(20, 20, 20) == 0
    assert _band(None) == "Pending"
    assert _band(90) == "Exemplary"
    assert _band(75) == "Proficient"
    assert _band(55) == "Developing"
    assert _band(35) == "Needs Improvement"


def test_griffin_payload_parser_reads_criterion_feedback_without_identifiers():
    result = _payload_scores({
        "criteria": [
            {"criterion_name": "Documentation & Clarity", "score": 88, "feedback": "Add source references."},
            {"title": "Technical Implementation & Evidence", "value": 76, "remark": "Show test evidence."},
        ],
        "reviewer_account_id": "private-reviewer-id",
    })
    assert result["documentationclarity"] == (88.0, "Add source references.")
    assert result["technicalimplementationevidence"] == (76.0, "Show test evidence.")
    assert all("reviewer" not in key for key in result)


def test_rubric_router_exposes_compulsory_student_and_faculty_paths():
    from app.api.student_rubrics import router

    paths = {route.path for route in router.routes}
    assert "/student/rubrics/me" in paths
    assert "/faculty/rubrics/mentees" in paths


def test_blind_review_serialization_does_not_expose_reviewer_identity():
    source = StudentRubricsService._student_scores.__code__
    assert source is not None
    import inspect
    implementation = inspect.getsource(StudentRubricsService._student_scores)
    assert "evaluator_account_id" not in implementation.split("blind_rows", 1)[-1]
    assert "reviewer_account_id" not in implementation
    assert "released_at.is_not(None)" in implementation
    assert 'BlindAssessmentAssignment.status == "SUBMITTED"' in implementation
