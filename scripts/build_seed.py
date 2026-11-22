"""One-off builder for the demo library and the starter recommendation pool.

It reads public Douban metadata, adds IMDb ratings where available, downloads
small covers for the demo works, and writes server/data/seed.json. It is never
needed at runtime; the app boots from the checked-in JSON.

Usage: .venv/bin/python scripts/build_seed.py
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.providers import douban, imdb  # noqa: E402

COVERS = ROOT / "server" / "static" / "covers"
SEED = ROOT / "server" / "data" / "seed.json"
UA = douban.UA

SERIES = [
    {"slug": "godfather", "title": "教父三部曲", "original_title": "The Godfather Trilogy",
     "media_type": "movie", "kind": "franchise",
     "overview": "科波拉用三部电影写尽一个家族的崛起、繁荣与孤独。权力越大，餐桌越空。"},
    {"slug": "lotr", "title": "指环王三部曲", "original_title": "The Lord of the Rings",
     "media_type": "movie", "kind": "franchise",
     "overview": "从夏尔到末日火山，一部关于友谊、诱惑与微小者承担大命运的史诗。"},
    {"slug": "before", "title": "爱在系列", "original_title": "The Before Trilogy",
     "media_type": "movie", "kind": "franchise",
     "overview": "十八年，三次相遇。理查德·林克莱特把爱情拍成了一场持续一生的对话。"},
    {"slug": "dune", "title": "沙丘", "original_title": "Dune",
     "media_type": "movie", "kind": "franchise",
     "overview": "厄拉科斯的沙、香料与预言。维伦纽瓦把太空歌剧拍成了缓慢而庄严的宿命。"},
    {"slug": "threebody", "title": "三体三部曲", "original_title": "Remembrance of Earth's Past",
     "media_type": "book", "kind": "franchise",
     "overview": "从红岸基地到宇宙尽头，刘慈欣把人类文明放进黑暗森林，逼我们重新想象尺度。"},
    {"slug": "blackmirror", "title": "黑镜", "original_title": "Black Mirror",
     "media_type": "tv", "kind": "show",
     "overview": "每一集都是一则关于技术、欲望与观看的现代寓言。"},
]

# media_type, douban_id, key, series, order, imdb id
WORKS = [
    ("movie", "1292052", "shawshank", None, None, "tt0111161"),
    ("movie", "1291841", "godfather", "godfather", 1, "tt0068646"),
    ("movie", "1299131", "godfather2", "godfather", 2, "tt0071562"),
    ("movie", "1294240", "godfather3", "godfather", 3, "tt0099674"),
    ("movie", "3541415", "inception", None, None, "tt1375666"),
    ("movie", "1889243", "interstellar", None, None, "tt0816692"),
    ("movie", "1291557", "mood", None, None, "tt0118694"),
    ("movie", "1291999", "chungking", None, None, "tt0109424"),
    ("movie", "1292434", "yiyi", None, None, "tt0244316"),
    ("movie", "26842702", "burning", None, None, "tt7282468"),
    ("movie", "35235502", "drive", None, None, "tt14039582"),
    ("movie", "3001114", "dune1", "dune", 1, "tt1160419"),
    ("movie", "35575567", "dune2", "dune", 2, "tt15239678"),
    ("movie", "1291571", "lotr1", "lotr", 1, "tt0120737"),
    ("movie", "1291572", "lotr2", "lotr", 2, "tt0167261"),
    ("movie", "1291552", "lotr3", "lotr", 3, "tt0167260"),
    ("movie", "1296339", "before1", "before", 1, "tt0112471"),
    ("movie", "1291990", "before2", "before", 2, "tt0381681"),
    ("movie", "10808442", "before3", "before", 3, "tt2209418"),
    ("tv", "7054120", "blackmirror1", "blackmirror", 1, "tt2085059"),
    ("tv", "25966044", "blackmirror3", "blackmirror", 3, "tt2085059"),
    ("tv", "3016187", "got1", None, None, "tt0944947"),
    ("tv", "35588177", "longseason", None, None, None),
    ("tv", "26647087", "threebodytv", None, None, None),
    ("tv", "20452350", "inside9", None, None, None),
    ("music", "1403307", "fantasy", None, None, None),
    ("music", "1406522", "yehuimei", None, None, None),
    ("music", "1394653", "okcomputer", None, None, None),
    ("music", "3775516", "inrainbows", None, None, None),
    ("music", "35292992", "jixinan", None, None, None),
    ("music", "1405324", "woqu2000", None, None, None),
    ("music", "6803995", "darkside", None, None, None),
    ("music", "26339045", "tpab", None, None, None),
    ("music", "11626047", "godsgame", None, None, None),
    ("music", "26859478", "blonde", None, None, None),
    ("book", "6082808", "solitude", None, None, None),
    ("book", "1870320", "cholera", None, None, None),
    ("book", "4913064", "alive", None, None, None),
    ("book", "1029791", "xu3", None, None, None),
    ("book", "2567698", "threebody1", "threebody", 1, None),
    ("book", "3066477", "threebody2", "threebody", 2, None),
    ("book", "37861642", "threebody3", "threebody", 3, None),
    ("book", "25985021", "sapiens", None, None, None),
    ("book", "1442869", "flowers", None, None, None),
    ("book", "35315153", "klara", None, None, None),
    ("book", "35546622", "inside", None, None, None),
]


FALLBACKS = {
    "before1": {
        "media_type": "movie", "title": "爱在黎明破晓前", "original_title": "Before Sunrise",
        "year": 1995, "creator": "理查德·林克莱特", "creators": ["理查德·林克莱特"],
        "genres": ["剧情", "爱情"], "countries": ["美国", "奥地利", "瑞士"],
        "languages": ["英语", "德语", "法语"], "tags": ["爱情", "对话", "旅行", "维也纳"],
        "summary": "火车上的偶遇变成维也纳的一夜漫步。两个年轻人谈死亡、爱情、上帝与时间，天亮前必须告别。",
        "douban_rating": 8.8, "douban_votes": 480000, "imdb_id": "tt0112471",
    },
    "before2": {
        "media_type": "movie", "title": "爱在日落黄昏时", "original_title": "Before Sunset",
        "year": 2004, "creator": "理查德·林克莱特", "creators": ["理查德·林克莱特"],
        "genres": ["剧情", "爱情"], "countries": ["美国", "法国"],
        "languages": ["英语", "法语"], "tags": ["爱情", "对话", "巴黎", "重逢"],
        "summary": "九年后在巴黎重逢，他们只有一个下午。所有没说完的话，都变成了更快的语速。",
        "douban_rating": 8.8, "douban_votes": 390000, "imdb_id": "tt0381681",
    },
    "before3": {
        "media_type": "movie", "title": "爱在午夜降临前", "original_title": "Before Midnight",
        "year": 2013, "creator": "理查德·林克莱特", "creators": ["理查德·林克莱特"],
        "genres": ["剧情", "爱情"], "countries": ["美国", "希腊"],
        "languages": ["英语", "希腊语"], "tags": ["爱情", "婚姻", "对话", "希腊"],
        "summary": "他们终于生活在一起，也开始为谁洗碗、谁妥协而争吵。爱情从相遇变成了日常的选择。",
        "douban_rating": 8.8, "douban_votes": 300000, "imdb_id": "tt2209418",
    },
    "blackmirror1": {
        "media_type": "tv", "title": "黑镜 第一季", "original_title": "Black Mirror",
        "year": 2011, "creator": "奥托·巴瑟斯特 / 尤洛斯·林", "creators": ["奥托·巴瑟斯特", "尤洛斯·林"],
        "genres": ["剧情", "科幻", "惊悚"], "countries": ["英国"], "languages": ["英语"],
        "tags": ["科技", "反乌托邦", "寓言", "英剧"], "summary": "三集独立故事，每一集都盯着屏幕时代的某一种恐惧。",
        "douban_rating": 9.4, "douban_votes": 500000, "imdb_id": "tt2085059",
        "episodes_count": 3, "seasons_count": 1, "runtime_minutes": 44,
    },
    "blackmirror3": {
        "media_type": "tv", "title": "黑镜 第三季", "original_title": "Black Mirror",
        "year": 2016, "creator": "欧文·哈里斯 / 乔·赖特", "creators": ["欧文·哈里斯", "乔·赖特"],
        "genres": ["剧情", "科幻", "惊悚"], "countries": ["美国", "英国"], "languages": ["英语"],
        "tags": ["科技", "反乌托邦", "寓言", "英剧"], "summary": "六集故事把评分、记忆、游戏与死亡都变成了产品。",
        "douban_rating": 9.0, "douban_votes": 240000, "imdb_id": "tt2085059",
        "episodes_count": 6, "seasons_count": 3, "runtime_minutes": 52,
    },
    "got1": {
        "media_type": "tv", "title": "权力的游戏 第一季", "original_title": "Game of Thrones",
        "year": 2011, "creator": "蒂莫西·范·帕腾 / 布莱恩·柯克", "creators": ["蒂莫西·范·帕腾", "布莱恩·柯克"],
        "genres": ["剧情", "奇幻", "冒险"], "countries": ["美国", "英国"], "languages": ["英语"],
        "tags": ["史诗", "权力", "家族", "奇幻"], "summary": "维斯特洛的七国为一顶王冠彼此撕咬，而北境之外的东西正在醒来。",
        "douban_rating": 9.5, "douban_votes": 600000, "imdb_id": "tt0944947",
        "episodes_count": 10, "seasons_count": 1, "runtime_minutes": 55,
    },
    "longseason": {
        "media_type": "tv", "title": "漫长的季节", "original_title": "The Long Season",
        "year": 2023, "creator": "辛爽", "creators": ["辛爽"],
        "genres": ["剧情", "家庭", "犯罪"], "countries": ["中国大陆"], "languages": ["汉语普通话"],
        "tags": ["东北", "悬案", "年代", "生活流"], "summary": "东北小城的一桩旧案，把三个老人和二十年的时间一起拖回那个秋天。",
        "douban_rating": 9.4, "douban_votes": 1000000, "episodes_count": 12, "seasons_count": 1, "runtime_minutes": 45,
    },
    "threebodytv": {
        "media_type": "tv", "title": "三体", "original_title": "Three-Body",
        "year": 2023, "creator": "杨磊", "creators": ["杨磊"],
        "genres": ["剧情", "科幻"], "countries": ["中国大陆"], "languages": ["汉语普通话"],
        "tags": ["科幻", "刘慈欣", "改编", "悬疑"], "summary": "纳米科学家汪淼被卷入一场跨越星际的倒计时，人类第一次看见自己在宇宙中的位置。",
        "douban_rating": 8.8, "douban_votes": 450000, "episodes_count": 30, "seasons_count": 1, "runtime_minutes": 45,
    },
    "inside9": {
        "media_type": "tv", "title": "9号秘事 第一季", "original_title": "Inside No. 9",
        "year": 2014, "creator": "大卫·科尔", "creators": ["大卫·科尔"],
        "genres": ["喜剧", "悬疑", "惊悚"], "countries": ["英国"], "languages": ["英语"],
        "tags": ["单元剧", "密室", "反转", "黑色幽默"], "summary": "每一集都发生在9号门牌之后，一个密闭空间，一次人性实验。",
        "douban_rating": 9.1, "douban_votes": 120000, "episodes_count": 6, "seasons_count": 1, "runtime_minutes": 30,
    },
}

ENTRIES: dict[str, dict[str, Any]] = {
    "shawshank": {"status": "done", "rating": 5.0, "favorite": True, "review": "重看时最动人的不再是越狱，而是安迪在广播里放莫扎特的那两分钟。自由先发生在耳朵里。"},
    "godfather": {"status": "done", "rating": 5.0, "favorite": True, "review": "每一场婚礼都在谈生意，每一次拥抱都在标价。科波拉把家族拍成了国家。"},
    "godfather2": {"status": "done", "rating": 5.0, "review": "父与子两条时间线互相照亮：一个在建立帝国，一个在失去灵魂。"},
    "godfather3": {"status": "done", "rating": 3.5, "review": "晚年的迈克尔终于想赎罪，但权力早已替他写好了结局。"},
    "inception": {"status": "done", "rating": 4.5, "review": "诺兰把影院变成了一台离心机。散场后你还在辨认哪一层是现实。"},
    "interstellar": {"status": "done", "rating": 4.5, "review": "最宏大的东西最后落在一封没寄出的家书上。"},
    "mood": {"status": "done", "rating": 5.0, "favorite": True, "review": "旗袍、走廊、雨声。两个人始终没有把爱说出口，于是整部电影都成了那句话的回声。"},
    "chungking": {"status": "done", "rating": 4.5, "review": "城市很快，感情很慢。凤梨罐头会过期，暗恋不会。"},
    "yiyi": {"status": "done", "rating": 5.0, "favorite": True, "review": "从婚礼到葬礼，杨德昌把一生装进两个多小时里，然后轻声说：你看，就是这样。"},
    "burning": {"status": "done", "rating": 5.0, "favorite": True, "review": "夕阳下的舞蹈像一场无声的审判。阶级不是背景，是空气。"},
    "drive": {"status": "done", "rating": 4.5, "review": "车在开，人却在原地。滨口龙介让沉默比台词更响。"},
    "dune1": {"status": "done", "rating": 4.0, "review": "沙丘不是冒险故事，是一则关于预言、殖民与权力的缓慢噩梦。"},
    "dune2": {"status": "wish", "rating": None, "review": ""},
    "lotr1": {"status": "done", "rating": 5.0, "review": "第一次意识到，史诗也可以有如此温柔的脚步。"},
    "lotr2": {"status": "wish", "rating": None, "review": ""},
    "lotr3": {"status": "wish", "rating": None, "review": ""},
    "before1": {"status": "done", "rating": 4.5, "review": "整部电影就是一场散步，却把一生都谈完了。"},
    "before2": {"status": "done", "rating": 5.0, "favorite": True, "review": "九年之后，他们学会把遗憾说得像玩笑。"},
    "before3": {"status": "done", "rating": 4.5, "review": "爱情不再是相遇，而是每天重新选择留下。"},
    "blackmirror1": {"status": "done", "rating": 5.0, "review": "每一集都像一面太亮的镜子，照见我们为便利让渡了什么。"},
    "blackmirror3": {"status": "done", "rating": 4.5, "review": "科技没有变坏，变坏的是使用它的人。"},
    "got1": {"status": "done", "rating": 4.5, "review": "权力是一场没有裁判的游戏，最先死的是讲规则的人。"},
    "longseason": {"status": "done", "rating": 5.0, "favorite": True, "review": "东北的秋天很长，长到一个人可以用二十年等一个答案。"},
    "threebodytv": {"status": "done", "rating": 4.0, "review": "忠于原著的骨架，也保留了那种抬头看星星时的眩晕。"},
    "inside9": {"status": "doing", "rating": None, "progress": 0.5, "review": "每集一个密闭空间，一次人性实验。英式黑色幽默的刀锋。"},
    "fantasy": {"status": "done", "rating": 5.0, "review": "华语流行的语法在这一张里被改写。"},
    "yehuimei": {"status": "done", "rating": 5.0, "favorite": True, "review": "《以父之名》《东风破》《晴天》——三首歌就够一代人记一辈子。"},
    "okcomputer": {"status": "done", "rating": 5.0, "review": "世纪末的焦虑被做成了一张完美的唱片。"},
    "inrainbows": {"status": "done", "rating": 4.5, "review": "Radiohead 最接近温柔的一次，也是最低声的一次。"},
    "jixinan": {"status": "done", "rating": 5.0, "favorite": True, "review": "把华北平原的尘土吹进摇滚乐，万青是这一代人的史记。"},
    "woqu2000": {"status": "done", "rating": 4.5, "review": "朴树把青春唱成了一场没有终点的告别。"},
    "darkside": {"status": "done", "rating": 4.5, "review": "一张关于时间、疯狂和月之暗面的唱片，五十多年后仍然无懈可击。"},
    "tpab": {"status": "done", "rating": 4.5, "review": "爵士、放克与黑人自省，Kendrick 把流行乐做成了长诗。"},
    "godsgame": {"status": "done", "rating": 4.0, "review": "张悬把城市的孤独唱得很轻，却落得很重。"},
    "blonde": {"status": "done", "rating": 4.0, "review": "失恋被做成了雾气，听不清，也散不掉。"},
    "solitude": {"status": "done", "rating": 5.0, "favorite": True, "review": "家族史即大陆史。魔幻不是逃避现实，是让现实显形。"},
    "cholera": {"status": "done", "rating": 4.5, "review": "用一生等待一个人，究竟是忠贞还是执念？"},
    "alive": {"status": "done", "rating": 5.0, "review": "活着本身就是答案，尽管这个答案并不温柔。"},
    "xu3": {"status": "wish", "rating": None, "review": ""},
    "threebody1": {"status": "done", "rating": 5.0, "review": "黑暗森林之前，先有一个人对宇宙产生了怀疑。"},
    "threebody2": {"status": "done", "rating": 5.0, "review": "宇宙社会学不是设定，是一把递给读者的刀。"},
    "threebody3": {"status": "wish", "rating": None, "review": ""},
    "sapiens": {"status": "done", "rating": 4.0, "review": "把人类史压缩成一次认知革命，读完会重新看待‘我们’。"},
    "flowers": {"status": "done", "rating": 4.5, "review": "如果智慧可以被给予，痛苦是否也会被给予？"},
    "klara": {"status": "done", "rating": 4.0, "review": "石黑一雄让一个机器女孩替我们问：爱究竟是什么？"},
    "inside": {"status": "done", "rating": 4.5, "review": "理解中国经济，先理解地方政府。少见地把复杂问题讲得清楚。"},
}

MUSIC_CANDIDATES = [
    {"title": "万能青年旅店", "creator": "万能青年旅店", "year": 2010, "genres": ["摇滚", "独立"], "summary": "华北平原的潮湿、失真与诗意，一支乐队用铜管和吉他写出的小城史诗。"},
    {"title": "寓言", "creator": "王菲", "year": 2000, "genres": ["流行", "另类"], "summary": "五首歌连成一部关于爱与宿命的寓言，王菲最锋利也最华丽的一次。"},
    {"title": "Kid A", "creator": "Radiohead", "year": 2000, "genres": ["另类", "电子"], "summary": "摇滚乐队把吉他放下，用合成器和不安造出一座冰封的岛屿。"},
    {"title": "Homogenic", "creator": "Björk", "year": 1997, "genres": ["电子", "另类"], "summary": "冰岛的火山与弦乐，Björk 把脆弱唱成了最坚硬的形状。"},
    {"title": "黑梦", "creator": "窦唯", "year": 1994, "genres": ["摇滚", "实验"], "summary": "中国摇滚最幽暗的一次下潜，梦与噪音之间没有边界。"},
    {"title": "华丽的冒险", "creator": "陈绮贞", "year": 2005, "genres": ["民谣", "流行"], "summary": "把旅行、爱情和吉他装进一张唱片，温柔也可以是一种远行。"},
    {"title": "丑奴儿", "creator": "草东没有派对", "year": 2016, "genres": ["摇滚", "独立"], "summary": "丧与怒气被写成合唱，一代年轻人的无处安放。"},
    {"title": "Channel Orange", "creator": "Frank Ocean", "year": 2012, "genres": ["R&B", "灵魂"], "summary": "夏天、汽车电台和未说出口的爱，R&B 被重新发明。"},
    {"title": "good kid, m.A.A.d city", "creator": "Kendrick Lamar", "year": 2012, "genres": ["嘻哈"], "summary": "一张关于成长、街区和幸存的说唱电影，叙事精确到每个街角。"},
    {"title": "async", "creator": "坂本龙一", "year": 2017, "genres": ["氛围", "电子"], "summary": "病后写下的声音日记，钢琴、噪音与呼吸一样轻。"},
    {"title": "县城记", "creator": "五条人", "year": 2009, "genres": ["民谣", "摇滚"], "summary": "海丰县城的故事被唱成野生的民谣，粗粝、幽默又深情。"},
    {"title": "1701", "creator": "李志", "year": 2014, "genres": ["民谣", "摇滚"], "summary": "城市夜晚的疲惫与不甘，一张属于成年人的民谣唱片。"},
    {"title": "Cassa Nova", "creator": "落日飞车", "year": 2018, "genres": ["独立", "迷幻"], "summary": "潮湿的合成器与慢拍，像一场发生在台北夜里的梦。"},
    {"title": "万能青年旅店", "creator": "万能青年旅店", "year": 2010, "genres": ["摇滚", "独立"], "summary": "华北平原的潮湿、失真与诗意，一支乐队用铜管和吉他写出的小城史诗。"},
    {"title": "The Köln Concert", "creator": "Keith Jarrett", "year": 1975, "genres": ["爵士", "钢琴"], "summary": "一场没有排练的独奏，钢琴家与科隆的夜晚互相成就。"},
    {"title": "Punisher", "creator": "Phoebe Bridgers", "year": 2020, "genres": ["独立", "民谣"], "summary": "轻声的愤怒与温柔的自毁，一张适合深夜走路的唱片。"},
]

REVIEWS = {
    "shawshank": "重看时最动人的不再是越狱，而是安迪在广播里放莫扎特的那两分钟。自由先发生在耳朵里。",
    "mood": "旗袍、走廊、雨声。两个人始终没有把爱说出口，于是整部电影都成了那句话的回声。",
    "burning": "夕阳下的舞蹈像一场无声的审判。阶级不是背景，是空气。",
    "longseason": "东北的秋天很长，长到一个人可以用二十年等一个答案。",
    "solitude": "家族史即大陆史。魔幻不是逃避现实，是让现实显形。",
}


def download_cover(url: str, name: str) -> str:
    COVERS.mkdir(parents=True, exist_ok=True)
    path = COVERS / f"{name}.jpg"
    if path.exists() and path.stat().st_size > 1000:
        return f"/static/covers/{name}.jpg"
    if not url:
        return ""
    try:
        ref = "https://movie.douban.com/" if "doubanio" in url else "https://book.douban.com/"
        with httpx.Client(headers={"User-Agent": UA, "Referer": ref}, timeout=30, follow_redirects=True) as c:
            r = c.get(url)
            if r.status_code == 200 and len(r.content) > 1000:
                path.write_bytes(r.content)
                return f"/static/covers/{name}.jpg"
    except Exception:
        pass
    return url


def build() -> None:
    existing: dict[str, dict[str, Any]] = {}
    if SEED.exists():
        try:
            existing = {w["key"]: w for w in json.loads(SEED.read_text("utf-8")).get("works", []) if w.get("key")}
        except Exception:
            existing = {}
    works: list[dict[str, Any]] = []
    for media_type, douban_id, key, series_slug, order, imdb_id in WORKS:
        w = existing.get(key)
        if w:
            print("cached", key, flush=True)
        else:
            print("subject", media_type, douban_id, key, flush=True)
            w = douban.subject(media_type, douban_id)
        if not w:
            w = dict(FALLBACKS.get(key, {}))
            if not w:
                print("  !! failed", flush=True)
                continue
            print("  using fallback", flush=True)
        if not w.get("douban_id"):
            w["douban_id"] = douban_id
        w["key"] = key
        if series_slug:
            w["series_slug"] = series_slug
            w["series_order"] = order
        if imdb_id:
            w["imdb_id"] = imdb_id
        if media_type in ("movie", "tv") and (imdb_id or key in {"longseason", "threebodytv", "inside9"}):
            try:
                data = imdb.enrich(w)
            except Exception as exc:
                print("  imdb error", exc, flush=True)
                data = None
            if data:
                w["imdb_id"] = data.get("imdb_id") or imdb_id
                w["imdb_rating"] = data.get("imdb_rating")
                w["imdb_votes"] = data.get("imdb_votes")
                if not w.get("runtime_minutes") and data.get("imdb_runtime_minutes"):
                    w["runtime_minutes"] = data["imdb_runtime_minutes"]
                if not w.get("summary") and data.get("imdb_plot"):
                    w["summary"] = data["imdb_plot"]
                if not w.get("cover_url") and data.get("imdb_cover"):
                    w["cover_url"] = data["imdb_cover"]
                print("  imdb", w["imdb_id"], w.get("imdb_rating"), data.get("imdb_source"), flush=True)
        if not w.get("cover_url") and w.get("imdb_cover"):
            w["cover_url"] = w["imdb_cover"]
        w["cover_url"] = download_cover(w.get("cover_url", ""), douban_id)
        entry = ENTRIES.get(key)
        if entry:
            entry = dict(entry)
            entry.setdefault("favorite", False)
            entry.setdefault("progress", 0)
            if entry["status"] == "done":
                entry["finished_at"] = "2026-10-18"
            if entry["status"] == "doing":
                entry["started_at"] = "2026-11-02"
            w["entry"] = entry
        works.append(w)
        time.sleep(0.35)

    # Starter pool: public Douban charts, excluding anything already in the library.
    have = {w["douban_id"] for w in works if w.get("douban_id")}
    candidates: list[dict[str, Any]] = []
    seen = set(have)
    for collection, media_type, count in [
        ("movie_top250", "movie", 120),
        ("book_top250", "book", 100),
        ("tv_chinese_best_weekly", "tv", 12),
        ("tv_global_best_weekly", "tv", 12),
    ]:
        items = []
        for start in range(0, count + 20, 50):
            try:
                page = douban.collection_items(collection, start, min(50, count + 20 - start))
            except Exception as exc:
                print("collection error", collection, exc, flush=True)
                page = []
            items.extend(page)
            if len(page) < 50:
                break
            time.sleep(0.35)
        for item in items:
            if len([c for c in candidates if c["media_type"] == media_type]) >= count:
                break
            if not item.get("douban_id") or item["douban_id"] in seen:
                continue
            seen.add(item["douban_id"])
            item = dict(item)
            item.pop("entry", None)
            candidates.append(item)
        time.sleep(0.4)

    for item in MUSIC_CANDIDATES:
        item = dict(item)
        item.update({
            "media_type": "music", "douban_id": None, "imdb_id": None,
            "cover_url": "", "douban_rating": None, "imdb_rating": None,
            "countries": [], "tags": item["genres"],
        })
        candidates.append(item)

    series = []
    for s in SERIES:
        first = next((w for w in works if w.get("series_slug") == s["slug"]), None)
        s = dict(s)
        if first:
            s["cover_url"] = first.get("cover_url", "")
            s["douban_id"] = first.get("douban_id")
            s["imdb_id"] = first.get("imdb_id")
        series.append(s)

    payload = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "source_note": "Demo metadata from public Douban pages and IMDb ratings; covers are cached locally for this personal demo.",
        "series": series,
        "works": works,
        "candidates": candidates,
    }
    SEED.parent.mkdir(parents=True, exist_ok=True)
    SEED.write_text(json.dumps(payload, ensure_ascii=False, indent=2), "utf-8")
    print(f"wrote {len(works)} works, {len(candidates)} candidates -> {SEED}", flush=True)


if __name__ == "__main__":
    build()
