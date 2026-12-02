from __future__ import annotations

import sqlite3
from collections import Counter
from datetime import datetime
from typing import Any

from ..db import work_from_row
from .library import WORK_SELECT

# How much a genre pulls each of the four axes. Positive is the first pole:
# auteur, emotion, real, form-adventure.
GENRE_VECTORS: dict[str, tuple[float, float, float, float]] = {
    "剧情": (7, 4, 5, 2), "爱情": (5, 9, 4, 1), "家庭": (7, 7, 7, 0),
    "犯罪": (5, 2, 8, 3), "悬疑": (3, 1, 5, 7), "惊悚": (1, 1, 5, 8),
    "科幻": (2, -3, -8, 9), "奇幻": (-2, 1, -9, 8), "冒险": (-3, 0, -5, 10),
    "喜剧": (1, 4, 5, 3), "历史": (5, 2, 9, 1), "传记": (6, 3, 9, 1),
    "纪录片": (7, 1, 10, 4), "动画": (3, 6, -4, 7), "武侠": (0, 2, 1, 8),
    "音乐": (4, 8, 2, 7), "歌舞": (2, 8, 2, 7), "真人秀": (-8, 2, 6, 1),
    "文学": (9, 5, 4, 3), "小说": (8, 6, 4, 4), "散文": (7, 7, 6, 2),
    "诗歌": (10, 7, 4, 8), "哲学": (9, -4, 6, 8), "社会": (7, -2, 10, 3),
    "社科": (7, -4, 10, 3), "历史学": (6, -2, 10, 2), "心理学": (5, 3, 9, 4),
    "摇滚": (8, 7, 3, 9), "独立": (9, 6, 4, 8), "民谣": (8, 8, 6, 3),
    "流行": (0, 6, 3, 2), "电子": (5, 2, -3, 10), "实验": (10, 1, -5, 10),
    "嘻哈": (5, 3, 8, 7), "R&B": (3, 8, 5, 4), "灵魂": (4, 8, 6, 4),
    "爵士": (7, 5, 5, 7), "氛围": (7, 4, -3, 8), "古典": (8, 4, 3, 2),
    "乡村": (4, 6, 8, 1), "民乐": (7, 5, 7, 2),
}

COUNTRY_VECTORS = {
    "日本": (5, 3, 4, 3), "法国": (6, 5, 4, 5), "意大利": (5, 4, 5, 4),
    "中国大陆": (3, 4, 8, 1), "中国台湾": (7, 7, 6, 3), "中国香港": (5, 5, 6, 5),
    "韩国": (5, 4, 7, 4), "美国": (1, 3, 4, 3), "英国": (4, 2, 6, 3),
    "德国": (5, 0, 7, 6), "瑞典": (5, 3, 4, 5), "丹麦": (5, 2, 6, 6),
}

MEDIA_VECTORS = {
    "movie": (4, 3, 1, 4),
    "tv": (2, 3, 4, 2),
    "music": (5, 9, 0, 9),
    "book": (10, 2, 4, 4),
}

ARCHETYPES = {
    "AERX": ("暗房诗人", "把日常冲洗成微光，在别人的故事里辨认自己的影子。"),
    "AERC": ("人间观察者", "不急着下判断，先让每一个人物把话说完。"),
    "AEFX": ("梦境炼金术士", "相信想象不是逃避，而是抵达真实的另一条路。"),
    "AEFC": ("月光收藏家", "偏爱那些安静、缓慢、几乎要消失的东西。"),
    "AIRX": ("时代解剖师", "用结构、隐喻和历史，把时代拆开给你看。"),
    "AIRC": ("档案管理员", "在旧照片、旧街道和旧秩序里，寻找可被理解的线索。"),
    "AIFX": ("结构建筑师", "迷恋规则、尺度与形式，也迷恋规则崩塌的瞬间。"),
    "AIFC": ("经典守夜人", "愿意把时间交给那些经得起重看、重读、重听的作品。"),
    "GERX": ("类型造梦师", "知道类型是容器，而你想看容器里装进多少真实。"),
    "GERC": ("故事旅人", "相信一个好故事本身，就足以照亮一个晚上。"),
    "GEFX": ("银幕魔术师", "为奇观、节奏和那一下心跳加速而走进黑暗。"),
    "GEFC": ("周末放映员", "把作品当成生活的另一条时间线，定期赴约。"),
    "GIRX": ("叙事工程师", "喜欢拆解谜题，也喜欢看谜题如何反过来拆解人。"),
    "GIRC": ("秩序爱好者", "偏爱清晰的规则、漂亮的闭环和可靠的叙事。"),
    "GIFX": ("世界观设计师", "对庞大的设定、陌生的文明和新的规则毫无抵抗力。"),
    "GIFC": ("长夜读者", "愿意在一本书、一部剧里待很久，直到世界变得熟悉。"),
}

DECADE_LABEL = {1950: "战后余晖", 1960: "六十年代", 1970: "七十年代", 1980: "八十年代",
                1990: "九十年代", 2000: "千禧年代", 2010: "十年代", 2020: "当下"}
COUNTRY_TITLE = {"日本": "东亚幽微派", "法国": "欧陆漫游派", "中国大陆": "本土记忆派",
                 "中国台湾": "岛屿观察派", "中国香港": "港岛夜色派", "韩国": "半岛锋利派",
                 "美国": "大西洋彼岸派", "英国": "岛国冷幽默派"}


def _round(value: float) -> int:
    return max(12, min(94, int(round(value))))


def build_profile(conn: sqlite3.Connection, note: str = "") -> dict[str, Any]:
    rows = conn.execute(WORK_SELECT + " WHERE e.status IS NOT NULL AND e.status <> 'browsed'").fetchall()
    works = [work_from_row(r) for r in rows]
    if not works:
        return _empty_profile(note)

    axes_sum = [0.0, 0.0, 0.0, 0.0]
    total_weight = 0.0
    genres: Counter[str] = Counter()
    countries: Counter[str] = Counter()
    creators: Counter[str] = Counter()
    decades: Counter[int] = Counter()
    media: Counter[str] = Counter()
    ratings: list[float] = []
    reviews: list[str] = []
    rated_works: list[dict[str, Any]] = []
    favorites = 0

    for w in works:
        e = w["entry"]
        status = e["status"]
        rating = e.get("rating")
        weight = 1.0
        if status == "done":
            weight = (float(rating) / 10.0) if rating else 0.35
        elif status == "doing":
            weight = 0.55
        elif status == "wish":
            weight = 0.0
        elif status == "dropped":
            weight = 0.0
        weight = max(0.08, weight)
        total_weight += weight
        media[w["media_type"]] += 1
        if rating:
            ratings.append(float(rating))
        if e.get("favorite"):
            favorites += 1
        if (e.get("review") or "").strip():
            reviews.append(e["review"].strip())
        if rating:
            rated_works.append(w)
        if weight > 0:
            for g in w.get("genres", []):
                genres[g] += 1
                vec = GENRE_VECTORS.get(g)
                if vec:
                    for i in range(4):
                        axes_sum[i] += vec[i] * weight
            for c in w.get("countries", [])[:2]:
                countries[c] += 1
                vec = COUNTRY_VECTORS.get(c)
                if vec:
                    for i in range(4):
                        axes_sum[i] += vec[i] * weight * 0.45
            for cr in (w.get("creators") or [w.get("creator", "")])[:2]:
                if cr:
                    creators[cr] += 1
            if w.get("year"):
                decades[(int(w["year"]) // 10) * 10] += 1
            mv = MEDIA_VECTORS.get(w["media_type"], (0, 0, 0, 0))
            for i in range(4):
                axes_sum[i] += mv[i] * weight * 0.55

    scores = [50 + (axes_sum[i] / max(total_weight, 0.1)) * 2.15 for i in range(4)]
    # Keep the chart readable: a strong collection should reach the 70s/80s.
    for i in range(4):
        scores[i] = 50 + (scores[i] - 50) * 1.06
    scores = [_round(s) for s in scores]
    letters = ["A" if scores[0] >= 50 else "G", "E" if scores[1] >= 50 else "I",
               "R" if scores[2] >= 50 else "F", "X" if scores[3] >= 50 else "C"]
    code = "".join(letters)
    name, meaning = ARCHETYPES.get(code, ("拾光者", "在别人的作品里，收集自己的时间。"))

    top_genres = [g for g, _ in genres.most_common(5)]
    top_countries = [c for c, _ in countries.most_common(3)]
    top_creators = [c for c, _ in creators.most_common(4)]
    top_decade = decades.most_common(1)[0][0] if decades else None
    avg_rating = round(sum(ratings) / len(ratings), 2) if ratings else 0
    review_avg = round(sum(len(r) for r in reviews) / len(reviews)) if reviews else 0

    if avg_rating >= 9.0:
        rating_style = "慷慨型观众"
    elif avg_rating and avg_rating <= 7.2:
        rating_style = "克制型裁判"
    else:
        rating_style = "均衡型读者"

    mix_total = sum(media.values()) or 1
    media_mix = []
    for key in ("movie", "tv", "music", "book"):
        count = media.get(key, 0)
        media_mix.append({
            "type": key,
            "label": {"movie": "电影", "tv": "剧集", "music": "音乐", "book": "图书"}[key],
            "count": count,
            "percent": round(count * 100 / mix_total),
        })

    epithet = ""
    if top_countries and top_countries[0] in COUNTRY_TITLE:
        epithet = COUNTRY_TITLE[top_countries[0]]
    elif top_decade:
        epithet = DECADE_LABEL.get(top_decade, "")
    if top_decade:
        era = DECADE_LABEL.get(top_decade, "")
        if era and era not in epithet:
            epithet = f"{epithet} · {era}" if epithet else era

    genre_text = "、".join(top_genres[:3]) if top_genres else "尚未命名的类型"
    creator_text = "、".join(top_creators[:2]) if top_creators else "尚未反复遇见的创作者"
    summary = (
        f"你在 {len(works)} 部作品里留下了坐标，给 {len(ratings)} 部打了分，平均 {avg_rating:.2f} / 10。"
        f"你的高分反复落在{genre_text}，也反复回到{creator_text}。"
        f"你更像{name}：{meaning}"
    )
    if note:
        summary += f"\n\n你自己的注解：{note}"

    shadow = ""
    active_mix = [m for m in media_mix if m["type"] != "music"] or media_mix
    low_media = min(active_mix, key=lambda x: x["count"])
    if low_media["count"] <= 3:
        shadow = f"你的{low_media['label']}区还很空。也许下一次，去一个完全陌生的媒介里迷路。"
    elif ratings and avg_rating > 9.0:
        shadow = "你给分很慷慨。偶尔对一部作品苛刻一点，也许会更清楚自己真正在意什么。"
    else:
        shadow = "你的口味已经形成轮廓。下一步不是找更多同类，而是找一部会把它推翻的作品。"

    evidence = [
        f"{len(works)} 部作品，{len(ratings)} 次评分，{favorites} 次「心爱」",
        f"最常出现的类型：{genre_text}",
        f"最常回到的创作者：{creator_text}",
        f"平均评分 {avg_rating:.2f} / 10，{rating_style}",
    ]
    if review_avg:
        evidence.append(f"平均评论 {review_avg} 字，{('长评型' if review_avg > 60 else '短评型')}")
    if top_decade:
        evidence.append(f"年代重心：{DECADE_LABEL.get(top_decade, str(top_decade))}")

    top_works = sorted(
        [w for w in rated_works if w.get("entry", {}).get("rating")],
        key=lambda w: (-float(w["entry"]["rating"]), -(w.get("year") or 0)),
    )[:4]
    top_works_out = [{
        "id": w["id"], "title": w["title"], "media_type": w["media_type"],
        "rating": w["entry"]["rating"], "cover_url": w.get("cover_url", ""),
        "year": w.get("year"),
    } for w in top_works]

    return {
        "code": code,
        "name": name,
        "epithet": epithet,
        "meaning": meaning,
        "summary": summary,
        "shadow": shadow,
        "note": note,
        "axes": [
            {"key": "auteur", "label": "作者性", "left": "类型", "right": "作者", "value": scores[0], "letter": letters[0]},
            {"key": "emotion", "label": "情绪", "left": "思辨", "right": "情绪", "value": scores[1], "letter": letters[1]},
            {"key": "real", "label": "现实", "left": "幻想", "right": "现实", "value": scores[2], "letter": letters[2]},
            {"key": "form", "label": "形式", "left": "经典", "right": "冒险", "value": scores[3], "letter": letters[3]},
        ],
        "keywords": list(dict.fromkeys([*top_genres[:4], *top_countries[:1], DECADE_LABEL.get(top_decade, "") if top_decade else ""]))[:6],
        "top_genres": [{"name": g, "count": c} for g, c in genres.most_common(6)],
        "top_creators": [{"name": c, "count": n} for c, n in creators.most_common(5)],
        "top_countries": [{"name": c, "count": n} for c, n in countries.most_common(4)],
        "top_decade": top_decade,
        "decade_label": DECADE_LABEL.get(top_decade, "") if top_decade else "",
        "media_mix": media_mix,
        "stats": {
            "total": len(works),
            "rated": len(ratings),
            "avg_rating": avg_rating,
            "favorites": favorites,
            "reviews": len(reviews),
            "review_avg": review_avg,
            "rating_style": rating_style,
        },
        "evidence": evidence,
        "top_works": top_works_out,
        "updated_at": datetime.utcnow().isoformat(timespec="seconds"),
    }


def _empty_profile(note: str = "") -> dict[str, Any]:
    return {
        "code": "----", "name": "尚未显影", "epithet": "", "meaning": "先放入几部你真正喜欢的作品，人格才会慢慢显影。",
        "summary": "你的知识库还是空的。添加已看、已读、已听的作品，或从豆瓣导入收藏。",
        "shadow": "", "note": note, "axes": [
            {"key": "auteur", "label": "作者性", "left": "类型", "right": "作者", "value": 50, "letter": "-"},
            {"key": "emotion", "label": "情绪", "left": "思辨", "right": "情绪", "value": 50, "letter": "-"},
            {"key": "real", "label": "现实", "left": "幻想", "right": "现实", "value": 50, "letter": "-"},
            {"key": "form", "label": "形式", "left": "经典", "right": "冒险", "value": 50, "letter": "-"},
        ], "keywords": [], "top_genres": [], "top_creators": [], "top_countries": [],
        "top_decade": None, "decade_label": "", "media_mix": [], "top_works": [],
        "stats": {"total": 0, "rated": 0, "avg_rating": 0, "favorites": 0, "reviews": 0,
                  "review_avg": 0, "rating_style": ""},
        "evidence": [], "updated_at": datetime.utcnow().isoformat(timespec="seconds"),
    }
