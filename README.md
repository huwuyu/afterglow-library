# 拾光 Afterglow

一个 **本地优先** 的影视 / 图书知识库（音乐入口暂缓，数据模型保留）。

它把豆瓣的作品数据、IMDb 的影视评分，以及你自己的评分、短评、已看/想看状态放在同一个房间里；再从这些藏品里推算一张「审美人格卡」，给你一份不带广告的私人策展。

- 前端：[nsh (Native Shell)](https://github.com/longbridge/nsh) 的 TSX + Web 目标
- 后端：Python 3.9+ / FastAPI / SQLite
- 数据：豆瓣 rexxar JSON（Cookie / Token 登录后可用），IMDb GraphQL，Lightpanda 无头浏览器兜底
- 推荐：本地向量算法，**0 次大模型调用**，不消耗 token
- 数据位置：`data/afterglow.db`，凭证位置：`.secrets/douban.json`（0600，已 gitignore）

## 现在能做什么

- **两区 + 剧集**：电影 / 剧集 与 图书两个 tab；电影系列、图书三部曲、剧集季播都能归到「系列」页。详情页底部和系列页都会把全部季排成一条时间线，还没入库的下一季标「未入库」也能直接点开，按普通详情页查看分集与批注；演员按季从 TMDB 取，换季换人不会沿用上一季阵容。音乐入口暂时收起。
- **已看 / 想看 / 进行中 / 搁置**：每种媒介自动显示为「已看 / 已读 / 已听」「想看 / 想读 / 想听」。另有「仅浏览（browsed）」预览态：只在详情页和系列里可见，不算图书馆状态，不参与统计和豆瓣同步。
- **你的评分与评论**：0–10 分（支持 0.5 步进）、短评/长评、心爱标记；10 分自动标为心爱；详情页直接编辑，修改后可选择同步到豆瓣。豆瓣本身是 5 星，同步时 7.5–8.5 分映射为 4 星，9–10 分映射为 5 星。
- **多评分源**：TMDB、豆瓣、IMDb 三路数据并存；设置页可勾选显示哪些。
- **豆瓣 + TMDB 分工**：标题、海报、豆瓣评分和你的标记以豆瓣为准；简介、演员、crew、分集、TMDB 评分等补充资料来自 TMDB。已有豆瓣条目的作品不再按标题搜索 TMDB（用已有 TMDB ID 或 IMDb ID 定位），避免匹配到别的剧。
- **来源分离**：后端按 TMDB / 豆瓣 / IMDb 保存来源数据；详情页默认只按内容语言展示聚合结果。
- **中文海报**：优先保留豆瓣/中文海报；详情页支持点击放大。
- **中文简介**：中文简介来自 TMDB，缺失时用豆瓣补齐。
- **单独缓存**：设置页可分别开关 TMDB / 豆瓣 / IMDb 的来源缓存，以及是否默认同步豆瓣。
- **豆瓣导入 / 同步**：粘贴 Cookie / Token 验证登录，或直接填用户 ID 导入公开收藏；已完成、想看、进行中都会带过来。
- **双向同步**：本地修改可推回豆瓣；再次同步时，豆瓣新增作品自动加入，只有一边改动时自动合并，两边都改且不一致时进入类似 Git 的冲突选择（保留本地 / 采用豆瓣 / 合并）。在豆瓣删除（或标成「抛弃」）的作品会列成「豆瓣上找不到」，可以保留并推回，或从本地移除；只有完整读到收藏时才会做删除判断。同步按钮在「设置」页豆瓣卡片和「豆瓣导入」页顶部；豆瓣没有增量/聚合接口，所以每次会按每页 50 条分页读取收藏列表（通常 10–15 秒，30 秒内不允许重复同步），对比在本地完成，只有差异会写回。
- **评分与短评**：详情页可随时修改评分、短评、状态、心爱标记；可勾选「同时同步到豆瓣」。
- **看完即评**：在发现页点「看过」会弹出评分 / 短评对话框，也可以直接跳过。
- **IMDb 补全**：影视作品加入时自动查 IMDb；详情页可手动「补全 IMDb」；GraphQL 被限流时回退 **Lightpanda** 读取 IMDb 页面的 JSON-LD。
- **顶部搜索框**：像浏览器地址栏一样直接输入、回车搜索，支持 × 清除；搜索内容与结果页共享同一状态。
- **豆瓣搜索 + 直接详情**：JSON API 被限流时自动回退到豆瓣 HTML 搜索页的 `window.__DATA__`；点击搜索结果直接进入作品详情。已在馆藏的进入本地详情；不在馆藏的进入完整预览页，可加入想看 / 看过。
- **详情按需缓存**：进入详情时若本地没有缓存，直接用 TMDB 拉取；中文缺失再走豆瓣兜底。缓存成功后写入本地。
- **演员与作品**：详情页的演员行带人物头像；中文演员名优先豆瓣，缺失时用 TMDB。作品墙沿用图书馆的年代/类型筛选和海报缩放，点击作品进入详情。
- **详情页布局**：参考 Infuse 的信息层级（背景剧照 / 海报 / 标题与评分 / 简介 / 演员 / 系列 / 个人记录），不复制 Infuse 的闭源代码。
- **图书馆双区**：电影 / 剧集 与 图书两个 tab；音乐入口先收起（数据模型保留，不展示、不推荐）。
- **海报大小 + 筛选**：图书馆海报支持小（桌面 8 列）/ 中（6 列）/ 大（4 列）三档；可按年代（2020s / 2010s / … / 更早）和类型 / 题材组合筛选。
- **审美人格**：根据类型、标签、国别、创作者、年代、评分、评论长度等，生成 4 字母人格（如 `AERX · 暗房诗人`）与四条倾向轴。
- **推荐可回流**：推荐的「想看 / 看过」可以直接转为馆藏，之后继续评分、写评论。
- **导出**：`/api/export` 一键导出完整 JSON；`/docs` 有 OpenAPI。

## 快速启动

### 一键启动（推荐）

```bash
./scripts/start.sh          # 准备依赖 → 启动 API → 启动网页 → 打开浏览器
./scripts/start.sh --stop   # 停掉脚本启动的 API 和网页
```

macOS 也可以在 Finder 里双击 `start.command`，效果相同。首次运行会自动创建 `.venv` 并安装依赖；网页构建完成后自动打开 `http://127.0.0.1:8790/`。按 Ctrl+C 会同时停掉 API 和网页。API 日志在 `.run/logs/api.log`，端口可用 `PORT` / `API_PORT` 覆盖（前端 `lib/api.ts` 写死 8001，改端口需同步）。`scripts/dev.sh` 仍然可用，等同于 `start.sh`。

下面是手动分步启动的方式。

### 1. 依赖

- Python 3.9+
- [nsh CLI](https://nsh.dev/docs/installation)：`curl -fsSL https://nsh.dev/install.sh | sh`
- 可选：Lightpanda（首次运行会从 GitHub 下载到 `.tools/lightpanda`）

> 默认启动会创建 46 件演示藏品；当前工作区已经导入你的真实豆瓣数据（232 件），运行时数据库被 gitignore。

### 2. 安装后端虚拟环境

```bash
cd afterglow
python3 -m venv .venv
.venv/bin/pip install -r server/requirements.txt
```

### 3. 启动 API

```bash
cd afterglow
.venv/bin/uvicorn server.app:app --host 127.0.0.1 --port 8001
```

首次启动会从 `server/data/seed.json` 建立 46 件演示藏品、6 个系列和 54 个推荐候选。删除 `data/afterglow.db` 即可恢复初始演示数据。

### 4. 启动 nsh Web

另开一个终端：

```bash
cd afterglow
nsh run . --target web --port 8790
```

打开 `http://127.0.0.1:8790/`。

## 豆瓣登录 / Token

豆瓣没有面向个人开发者的公开 access token。本项目采用两种方式：

1. **浏览器登录后回填 Cookie**（推荐）：在浏览器登录豆瓣 → 开发者工具 → Network，刷新后点第一条 `www.douban.com` 文档请求 → 从 Request Headers 复制整行 `Cookie`（连 `Cookie:` 一起粘贴也可以）。用户 ID 会自动从 `dbcl2` / 个人主页地址识别，不用手填。
2. **直接填用户 ID**：读取公开收藏。想读取自己的完整/私密收藏，需要第 1 步的登录 Cookie。

安全边界：

- 应用**不接收豆瓣密码**，不实现验证码绕过。
- Cookie 只保存在 `.secrets/douban.json`，文件权限 `0600`，已加入 `.gitignore`。
- Cookie 只发给 `douban.com` 的请求；不会进入 Git、不会上传到第三方。
- 退出登录会删除本地凭证。Cookie 过期后重新复制即可。
- 该能力用于**个人、非商业**的本地收藏管理；请遵守豆瓣的服务条款，不要批量抓取或 redistribute 数据。

## 数据管线

```
nsh Web (127.0.0.1:8790)
        │ JSON over HTTP
        ▼
FastAPI (127.0.0.1:8001)
        ├── 豆瓣 rexxar API ── 作品 / 收藏 / 评分 / 评论
        │       └── 403 / 频率限制 → 豆瓣 HTML 搜索页 window.__DATA__
        ├── IMDb GraphQL ───── 评分 / 票数 / 简介 / 海报
        │       └── 403 / 超时 → Lightpanda fetch IMDb 页面 → JSON-LD
        └── SQLite (WAL) + 本地封面缓存
```

- **Lightpanda** 是非 Chromium 的无头浏览器，`scripts/install_lightpanda.sh` 会装到 `.tools/lightpanda`。它只用于 IMDb 兜底和离线校验，不参与前端渲染。
- 封面通过 `/api/image?url=...` 代理并缓存到 `server/static/cache/`，避免豆瓣的 Referer / 防盗链问题。
- 所有请求都由本机后端发起；前端只与 `127.0.0.1` 通信。

## 审美人格与推荐

人格不是让模型编一段话，而是从真实行为里算出来的：

- 四条轴：作者性 ↔ 类型性、情绪 ↔ 思辨、现实 ↔ 幻想、形式冒险 ↔ 经典。
- 输入：作品的类型、标签、国别、年代、创作者，你的评分、状态、心爱标记、评论长度。
- 输出：`AERX` 这样的四字母代码、人格名、四条轴分数、关键词、证据、媒介配比、最爱的作品。
- 推荐分数：`相似度 × 0.72 + 豆瓣/IMDb 口碑 × 0.22 + 媒介新鲜度 × 0.06`，并按媒介配额策展，避免整页都是电影。
- 每次「换一批」会换一组候选；推荐项保存后即成为馆藏，可继续评分/评论。

算法说明见 `server/services/persona.py` 与 `server/services/recommend.py`。

## API 一览

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查、Lightpanda 是否可用 |
| GET | `/api/bootstrap` | 前端首屏：馆藏、系列、统计、人格、设置、登录态 |
| GET | `/api/works?media_type=&status=&q=` | 筛选馆藏 |
| GET | `/api/works/{id}?enrich=1` | 详情，`enrich=1` 时补 IMDb |
| POST | `/api/works` | 从搜索结果/手动添加作品 |
| PATCH | `/api/works/{id}/entry` | 状态、评分、评论、心爱 |
| DELETE | `/api/works/{id}/entry` | 从图书馆移除 |
| POST | `/api/works/{id}/enrich` | 补全 IMDb |
| GET | `/api/search?q=&media_type=` | 豆瓣搜索 + HTML 兜底 |
| GET | `/api/preview?media_type=&douban_id=` | 搜索结果的实时详情（不落库） |
| POST | `/api/works/{id}/refresh?persist=1` | 刷新简介；`persist=0` 只预览不保存 |
| POST | `/api/works/refresh-summaries` | 按作品批量缓存（后台任务） |
| GET | `/api/works/refresh-summaries/status` | 批量任务进度 |
| GET | `/api/summary-stats` | 已缓存 / 待缓存统计 |
| GET | `/api/works/{id}/cast` | 演员列表（豆瓣优先） |
| GET | `/api/people/resolve?name=` | 解析演员并返回简介 / 代表作 |
| GET | `/api/people/{id}` | 已缓存的演员资料 |
| POST | `/api/sync/douban` | 与豆瓣对账，返回新增 / 采纳 / 推送 / 冲突 |
| POST | `/api/sync/douban/resolve` | 冲突选择：local / remote / merge |
| GET | `/api/series` | 系列/季播分组 |
| POST | `/api/series/{id}/seasons/{n}/open` | 展开未入库的一季（按 browsed 建记录，不进图书馆） |
| GET | `/api/profile` | 重新计算人格 |
| GET | `/api/recommendations` | 推荐 8 件 |
| POST | `/api/recommendations/{id}/save` | 推荐转为馆藏 |
| POST | `/api/auth/douban` | 验证并保存 Cookie/Token |
| GET | `/api/auth/douban/status` | 登录态（脱敏） |
| DELETE | `/api/auth/douban` | 清除凭证 |
| POST | `/api/import/douban` | 导入豆瓣收藏 |
| GET | `/api/export` | 导出完整 JSON |
| GET | `/api/image?url=` | 封面代理 + 本地缓存 |

完整 OpenAPI：`http://127.0.0.1:8001/docs`。

## 测试

```bash
cd afterglow
# 前端：nsh 原生 headless 引擎（不启动 Chrome/Firefox）
nsh test App.test.tsx   # 15 tests

# 类型检查
nsh check .

# 后端：curl 冒烟
curl -s http://127.0.0.1:8001/api/health
curl -s http://127.0.0.1:8001/api/bootstrap | python3 -m json.tool | head
```

`nsh test` 覆盖首屏、详情页、系列页、发现页、豆瓣设置页、图书馆双区、搜索结果详情、「看过」评分弹窗、演员页、悬停预览、演员外部作品详情和未入库季的展开、系列页补齐未入库的季。

## 项目结构

```
afterglow/
├── App.tsx                 nsh 根组件 / 状态与路由
├── components/             图书馆、系列、发现、详情、搜索、导入、设置
├── lib/                    API 客户端与类型
├── server/
│   ├── app.py              FastAPI 路由
│   ├── db.py               SQLite schema / seed loader
│   ├── auth.py             豆瓣 Cookie 凭证（0600）
│   ├── providers/          douban.py, douban_write.py, imdb.py
│   ├── services/           library.py, persona.py, recommend.py
│   ├── data/seed.json      演示数据
│   └── static/covers/      演示封面（本地缓存）
├── start.command           macOS 双击一键启动
├── scripts/                一键启动、种子生成、Lightpanda
├── docs/research.md        同类开源项目调研
└── data/afterglow.db       运行时数据库（gitignore）
```

## 设计取舍

- **没有直接 fork NeoDB / Yamtrack**：它们分别覆盖了「豆瓣导入 + 全媒介 + API」或「季集追踪」，但都是偏重的 Django 服务，且没有 nsh 前端与本地人格/推荐层。这里只复用它们验证过的产品模型：条目、状态、评分、评论、系列、导入。
- **不让模型参与推荐**：审美人格和推荐都是可解释的本地算法，符合「尽量少用 token」；也避免把私人收藏发给第三方模型。
- **单用户、无账号体系**：这是本地房间，不是社交网络。需要多用户时再加认证，不应伪装成已支持。
- **豆瓣写入是显式动作**：详情页默认勾选同步，可以取消；同步页会明确列出推送与冲突。豆瓣短评上限 350 字，超出部分只保留在本地。
- **音乐暂缓**：界面暂时只展示电影 / 剧集 / 图书；音乐数据模型和 API 保留，避免以后迁移。
- **单页本地 Web**：nsh 的 Web 目标同时保留未来打包 macOS / iOS / Android 的可能。

## 已知边界

- 豆瓣接口没有稳定性承诺；遇到 403 / 频率限制时 HTML 搜索兜底也可能被限流。登录 Cookie 能显著提高稳定性。
- 导入默认每类最多读取 300 条（按页拉取），重复导入可增量补齐；不是全量同步器。
- IMDb GraphQL 使用公开页面接口，受 IMDb 使用条款约束，仅作个人参考。
- 演示数据中的评分与简介时间为 2026 年快照；真实数据以导入时为准。
- 中文简介按 TMDB → 豆瓣顺序补齐；详情页可点「刷新资料（自动保存）」重新拉取并写回本地。
- 无头浏览器验证使用 Lightpanda；UI 的交互测试使用 nsh 自带的 headless 引擎，不依赖 Chrome/Firefox。

## License / 数据

代码以 MIT 方式使用；作品元数据、封面、评分归原平台与权利人所有。演示数据仅用于本地个人知识库展示，不构成对豆瓣 / IMDb 数据的再分发授权。
