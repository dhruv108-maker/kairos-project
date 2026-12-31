"""Tenant-scoped student statistical inference using deterministic statistics."""
from __future__ import annotations

from math import erf, exp, log, sqrt
from statistics import mean, median, stdev
from typing import Any, Iterable


def _quantile(values: list[float], fraction: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    position = (len(ordered) - 1) * fraction
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    weight = position - lower
    return round(ordered[lower] * (1 - weight) + ordered[upper] * weight, 3)


def _normal_cdf(value: float) -> float:
    return 0.5 * (1 + erf(value / sqrt(2)))


def _ols(values: list[float]) -> dict[str, Any]:
    count = len(values)
    if count < 2:
        return {"sample_size": count, "slope_per_period": None, "r_squared": None,
                "next_period_forecast": None, "ci_95": None, "availability": "insufficient_data"}
    xs = list(range(1, count + 1))
    x_bar, y_bar = mean(xs), mean(values)
    ss_x = sum((x - x_bar) ** 2 for x in xs)
    slope = sum((x - x_bar) * (y - y_bar) for x, y in zip(xs, values)) / ss_x
    intercept = y_bar - slope * x_bar
    predicted = [intercept + slope * x for x in xs]
    ss_res = sum((y - estimate) ** 2 for y, estimate in zip(values, predicted))
    ss_tot = sum((y - y_bar) ** 2 for y in values)
    r2 = 1.0 if ss_tot == 0 and ss_res == 0 else (0.0 if ss_tot == 0 else 1 - ss_res / ss_tot)
    residual_se = sqrt(ss_res / (count - 2)) if count > 2 else None
    next_x = count + 1
    forecast = intercept + slope * next_x
    margin = 1.96 * residual_se * sqrt(1 + 1 / count + (next_x - x_bar) ** 2 / ss_x) if residual_se is not None else None
    return {"sample_size": count, "slope_per_period": round(slope, 4), "r_squared": round(r2, 4),
            "next_period_forecast": round(forecast, 3),
            "prediction_interval_95": [round(forecast - margin, 3), round(forecast + margin, 3)] if margin is not None else None,
            "availability": "estimated" if margin is not None else "insufficient_residual_degrees_of_freedom"}


def _cohort_metric(value: float | None, peers: list[float]) -> dict[str, Any]:
    values = [float(item) for item in peers if item is not None]
    if value is None:
        return {"value": None, "cohort_size": len(values), "availability": "missing_student_value"}
    if not values:
        return {"value": round(value, 3), "cohort_size": 0, "availability": "no_cohort_data"}
    avg = mean(values)
    sd = stdev(values) if len(values) > 1 else 0.0
    rank = 100 * (sum(item < value for item in values) + 0.5 * sum(item == value for item in values)) / len(values)
    return {"value": round(value, 3), "cohort_size": len(values), "cohort_mean": round(avg, 3),
            "cohort_stddev": round(sd, 3), "z_score": round((value - avg) / sd, 3) if sd else None,
            "percentile_rank": round(rank, 1),
            "cohort_iqr": [_quantile(values, .25), _quantile(values, .75)]}


def _entropy(labels: Iterable[str]) -> float | None:
    counts: dict[str, int] = {}
    total = 0
    for label in labels:
        counts[label] = counts.get(label, 0) + 1
        total += 1
    if not total:
        return None
    return round(-sum((count / total) * log(count / total, 2) for count in counts.values()), 4)


def _logistic(score: float) -> float:
    score = max(-30.0, min(30.0, score))
    return 1 / (1 + exp(-score))


def compute_student_inference(
    db: Any,
    institution_id: str,
    student_id: int,
    *,
    cgpa: float | None = None,
    attendance_pct: float | None = None,
    academic_series: list[float] | None = None,
    weekly_hours: list[float] | None = None,
    griffin_scores: list[float] | None = None,
    cohort_values: dict[str, list[float]] | None = None,
    log_weekdays: list[str] | None = None,
    career_track: str | None = None,
    verified_naac_count: int = 0,
    internship_hours: float = 0,
    target_hours: float = 120,
    interview_conversion_rate: float = 0,
    log_consistency_rate: float | None = None,
    self_ratings: list[float] | None = None,
    mentor_ratings: list[float] | None = None,
) -> dict[str, Any]:
    """Compute a student payload from tenant-filtered inputs supplied by the data adapter.

    The db/institution/student parameters form the stable orchestration interface. The API
    adapter performs database reads and passes only rows scoped to institution_id/student_id.
    """
    del db
    cohort_values = cohort_values or {}
    academic_series = academic_series or []
    weekly_hours = weekly_hours or []
    griffin_scores = griffin_scores or []
    self_ratings = self_ratings or []
    mentor_ratings = mentor_ratings or []
    metrics = {
        "cgpa": _cohort_metric(cgpa, cohort_values.get("cgpa", [])),
        "internship_logged_hours": _cohort_metric(sum(weekly_hours), cohort_values.get("internship_logged_hours", [])),
        "log_consistency_rate": _cohort_metric(
            log_consistency_rate,
            cohort_values.get("log_consistency_rate", [])),
        "griffin_score": _cohort_metric(mean(griffin_scores) if griffin_scores else None, cohort_values.get("griffin_score", [])),
    }
    z_values = [item["z_score"] for item in metrics.values() if item.get("z_score") is not None]
    composite_z = mean(z_values) if z_values else None
    learner_tier = "advanced" if composite_z is not None and composite_z >= .85 else (
        "remedial_support" if (composite_z is not None and composite_z <= -.85) or
        (attendance_pct is not None and attendance_pct < 75) else "standard")
    academic_trend = _ols([float(x) for x in academic_series])
    hours_trend = _ols([float(x) for x in weekly_hours])
    griffin_trend = _ols([float(x) for x in griffin_scores])
    weekdays = [str(x) for x in (log_weekdays or [])]
    weekday_counts = {day: weekdays.count(day) for day in ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")}
    total_logs = sum(weekday_counts.values())
    weekday_entropy = _entropy(weekdays)
    self_avg = mean(self_ratings) if self_ratings else None
    mentor_avg = mean(mentor_ratings) if mentor_ratings else None
    rating_delta = self_avg - mentor_avg if self_avg is not None and mentor_avg is not None else None
    rating_t = None
    significant = False
    if rating_delta is not None and len(self_ratings) > 1 and len(mentor_ratings) > 1:
        se = sqrt(stdev(self_ratings) ** 2 / len(self_ratings) + stdev(mentor_ratings) ** 2 / len(mentor_ratings))
        if se:
            rating_t = rating_delta / se
            significant = abs(rating_t) >= 1.96
    recent = weekly_hours[-1] if weekly_hours else None
    baseline = mean(weekly_hours[-5:-1]) if len(weekly_hours) >= 5 else None
    anomalies = []
    if recent is not None and baseline and recent <= baseline * .58:
        anomalies.append({"code": "weekly_hours_drop", "severity": "warning",
                          "message": f"Weekly logged hours decreased {round((1-recent/baseline)*100)}% from the preceding four-week baseline."})
    if attendance_pct is not None and attendance_pct < 75:
        anomalies.append({"code": "attendance_below_threshold", "severity": "high", "message": "Attendance is below the 75% intervention threshold."})
    track = career_track or "campus_placement"
    track_weights = {
        "campus_placement": (1.0, .8, .8, 1.0, .9),
        "higher_studies_foreign": (1.1, 1.0, .7, .5, .7),
        "research": (1.0, 1.1, .9, .4, .5),
        "entrepreneurship": (.7, .6, .8, .8, .7),
        "competitive_exams": (1.2, .6, .4, .2, .6),
    }
    weights = track_weights.get(track, track_weights["campus_placement"])
    cgpa_z = metrics["cgpa"].get("z_score") or 0.0
    griffin_score = mean(griffin_scores) / 100 if griffin_scores else .5
    internship_ratio = min(1.0, internship_hours / max(1.0, target_hours))
    artifacts = min(1.0, verified_naac_count / 3)
    conversion = max(0.0, min(1.0, interview_conversion_rate))
    features = [max(-2, min(2, cgpa_z)) / 2, artifacts, griffin_score, internship_ratio, conversion]
    log_odds = -1.1 + sum(value * weight * 1.35 for value, weight in zip(features, weights))
    readiness = round(_logistic(log_odds) * 100, 1)
    drivers = []
    for name, increment, weight in (
        ("Completing a verified NAAC evidence artifact", 1 / 3, weights[1]),
        ("Completing planned internship hours", min(1.0, 20 / max(1.0, target_hours)), weights[3]),
        ("Improving interview conversion", .1, weights[4]),
    ):
        improved = list(features)
        index = {"Completing a verified NAAC evidence artifact": 1,
                 "Completing planned internship hours": 3, "Improving interview conversion": 4}[name]
        improved[index] = min(1.0, improved[index] + increment)
        lift = (_logistic(-1.1 + sum(value * w * 1.35 for value, w in zip(improved, weights))) * 100) - readiness
        drivers.append({"driver": name, "estimated_readiness_lift_pct": round(lift, 1)})
    drivers.sort(key=lambda row: row["estimated_readiness_lift_pct"], reverse=True)
    return {
        "institution_id": institution_id, "student_id": student_id, "career_track": track,
        "cohort_benchmarks": metrics, "composite_cohort_z": round(composite_z, 3) if composite_z is not None else None,
        "recommended_learner_tier": learner_tier,
        "trajectories": {"sgpa": academic_trend, "weekly_logged_hours": hours_trend, "griffin_versions": griffin_trend},
        "career_readiness": {"probability_pct": readiness, "model": "transparent_logistic_prior_v1",
                             "sensitivity_drivers": drivers[:3],
                             "caveat": "Heuristic posterior-style score, not a calibrated or validated probability."},
        "behavior": {"weekday_counts": weekday_counts, "weekday_entropy_bits": weekday_entropy,
                     "rating_delta_self_minus_mentor": round(rating_delta, 3) if rating_delta is not None else None,
                     "rating_t_statistic": round(rating_t, 3) if rating_t is not None else None,
                     "rating_bias_significant_approx": significant},
        "anomaly_flags": anomalies,
    }
