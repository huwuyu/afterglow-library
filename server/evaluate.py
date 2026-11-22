"""Offline evaluation for the local recommender.

The library has one user, so user-user collaborative filtering is not
identifiable. This benchmark compares content models on a held-out split of
the user's own ratings: 9-10/favorite are positives, <=8 are negatives.
"""
from __future__ import annotations

import math
import random
from collections import defaultdict
from typing import Any, Callable, Iterable

from .db import db, work_from_row
from .services.library import WORK_SELECT
from .services.recommend import _cosine, _quality, _work_tokens


def _features(w: dict[str, Any]) -> dict[str, float]:
    return _work_tokens(w)


def _weighted_profile(works: Iterable[dict[str, Any]]) -> dict[str, float]:
    profile: dict[str, float] = defaultdict(float)
    for w in works:
        weight = max(0.5, float((w.get("entry") or {}).get("rating") or 8.0) / 10.0)
        for k, v in _features(w).items():
            profile[k] += v * weight
    return dict(profile)


def _tfidf_scorer(train: list[dict[str, Any]]) -> Callable[[dict[str, Any]], float]:
    docs = [_features(w) for w in train]
    df: dict[str, int] = defaultdict(int)
    for doc in docs:
        for key in doc:
            df[key] += 1
    n = max(len(docs), 1)
    idf = {k: math.log((1 + n) / (1 + d)) + 1 for k, d in df.items()}

    def vector(doc: dict[str, float]) -> dict[str, float]:
        return {k: v * idf.get(k, math.log(1 + n) + 1) for k, v in doc.items()}

    centroid: dict[str, float] = defaultdict(float)
    for doc in docs:
        for k, v in vector(doc).items():
            centroid[k] += v
    for k in centroid:
        centroid[k] /= n
    norm = math.sqrt(sum(v * v for v in centroid.values())) or 1.0
    centroid = {k: v / norm for k, v in centroid.items()}

    def score(w: dict[str, Any]) -> float:
        vec = vector(_features(w))
        nv = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        return sum(v * centroid.get(k, 0.0) for k, v in vec.items()) / nv

    return score


def _affinity_scorer(train: list[dict[str, Any]]) -> Callable[[dict[str, Any]], float]:
    """Rating-centered feature lift with simple shrinkage."""
    ratings = [float((w.get("entry") or {}).get("rating") or 0) for w in train if (w.get("entry") or {}).get("rating")]
    if not ratings:
        return lambda _w: 0.0
    mean = sum(ratings) / len(ratings)
    sums: dict[str, float] = defaultdict(float)
    counts: dict[str, int] = defaultdict(int)
    for w in train:
        rating = (w.get("entry") or {}).get("rating")
        if not rating:
            continue
        centered = float(rating) - mean
        for key in _features(w):
            sums[key] += centered
            counts[key] += 1

    def score(w: dict[str, Any]) -> float:
        keys = list(_features(w))
        if not keys:
            return 0.0
        total = sum(sums[k] / (counts[k] + 4.0) for k in keys)
        return total / math.sqrt(len(keys))

    return score


def _auc(pos: list[float], neg: list[float]) -> float:
    if not pos or not neg:
        return 0.0
    wins = 0.0
    for p in pos:
        for n in neg:
            wins += 1.0 if p > n else 0.5 if p == n else 0.0
    return wins / (len(pos) * len(neg))


def _ndcg(scores: list[tuple[float, int]], k: int = 10) -> float:
    ranked = sorted(scores, key=lambda x: x[0], reverse=True)[:k]
    dcg = sum((1.0 if rel else 0.0) / math.log2(i + 2) for i, (_, rel) in enumerate(ranked))
    ideal = sum(1.0 / math.log2(i + 2) for i in range(min(k, sum(rel for _, rel in scores))))
    return dcg / ideal if ideal else 0.0


def _recall(scores: list[tuple[float, int]], k: int = 10) -> float:
    ranked = sorted(scores, key=lambda x: x[0], reverse=True)[:k]
    total = sum(rel for _, rel in scores)
    return sum(rel for _, rel in ranked) / total if total else 0.0


def evaluate(folds: int = 5, k: int = 10) -> dict[str, Any]:
    with db() as conn:
        rows = conn.execute(WORK_SELECT + " WHERE e.rating IS NOT NULL").fetchall()
    works = [work_from_row(r) for r in rows if (work_from_row(r).get("entry") or {}).get("rating") is not None]
    positives = [w for w in works if float(w["entry"]["rating"]) >= 9.0 or w["entry"].get("favorite")]
    negatives = [w for w in works if float(w["entry"]["rating"]) <= 8.0 and not w["entry"].get("favorite")]
    # Deterministic shuffle, then stratify each label across folds.
    rng = random.Random(20261122)
    rng.shuffle(positives)
    rng.shuffle(negatives)
    results = {name: {"auc": [], "ndcg": [], "recall": []} for name in ("manual", "tfidf", "affinity", "hybrid", "quality")}
    for fold in range(folds):
        test_pos = positives[fold::folds]
        test_neg = negatives[fold::folds]
        train_pos = [w for w in positives if w not in test_pos]
        train_all = [w for w in works if w not in test_pos and w not in test_neg]
        profile = _weighted_profile(train_pos)
        tfidf = _tfidf_scorer(train_all)
        affinity = _affinity_scorer(train_pos)
        test = [(w, 1) for w in test_pos] + [(w, 0) for w in test_neg]
        if not test_pos or not test_neg:
            continue
        scored: dict[str, list[tuple[float, int]]] = {name: [] for name in results}
        for w, rel in test:
            manual = _cosine(profile, _features(w))
            td = tfidf(w)
            quality = _quality(w)
            scored["manual"].append((manual, rel))
            scored["tfidf"].append((td, rel))
            affinity_score = affinity(w)
            scored["affinity"].append((affinity_score, rel))
            scored["hybrid"].append((manual * 0.35 + td * 0.10 + affinity_score * 0.35 + quality * 0.20, rel))
            scored["quality"].append((quality, rel))
        for name, items in scored.items():
            pos = [s for s, rel in items if rel]
            neg = [s for s, rel in items if not rel]
            results[name]["auc"].append(_auc(pos, neg))
            results[name]["ndcg"].append(_ndcg(items, k))
            results[name]["recall"].append(_recall(items, k))
    out = {"folds": folds, "k": k, "positives": len(positives), "negatives": len(negatives),
           "note": "single-user library: user-user collaborative filtering is not identifiable",
           "models": {}}
    for name, vals in results.items():
        if not vals["auc"]:
            continue
        out["models"][name] = {
            "auc": round(sum(vals["auc"]) / len(vals["auc"]), 3),
            "ndcg_at_k": round(sum(vals["ndcg"]) / len(vals["ndcg"]), 3),
            "recall_at_k": round(sum(vals["recall"]) / len(vals["recall"]), 3),
        }
    return out


if __name__ == "__main__":
    import json
    print(json.dumps(evaluate(), ensure_ascii=False, indent=2))
