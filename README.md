# 拾光 Afterglow

![License: MIT](https://img.shields.io/badge/License-MIT-e0a45a.svg)
![Python](https://img.shields.io/badge/Python-3.9%2B-4b8bbe.svg)
![Frontend](https://img.shields.io/badge/frontend-nsh%20TSX-8fae9d.svg)

一个 **本地优先** 的影视 / 图书私人知识库：把豆瓣的作品数据、IMDb 与 TMDB 的补充资料，和你自己的评分、短评、观看状态放在同一个房间里，再从这些藏品里算出一张「审美人格卡」和一份不带广告的私人策展。

> A local-first personal library for films, series and books. It merges Douban metadata with IMDb / TMDB enrichment and your own ratings and notes, then derives an explainable taste profile and recommendations — entirely on your machine, with zero LLM calls.

- 前端：[nsh (Native Shell)](https://github.com/longbridge/nsh) 的 TSX + Web 目标
- 后端：Python 3.9+ / FastAPI / SQLite
- 数据：豆瓣 rexxar JSON、IMDb GraphQL、TMDB，Lightpanda 无头浏览器兜底
- 推荐：本地向量算法，**0 次大模型调用**，不消耗 token、不上传收藏

## 功能

**馆藏**

- 电影 / 剧集 与 图书两个分区，音乐入口暂缓（数据模型保留）。
- 电影系列、图书三部曲、剧集季播归入「系列」页；详情页与系列页把全部季排成时间线，未入库的下一季标「未入库」也能直接点开。
- 图书馆海报三档缩放（桌面 8 / 6 / 4 列），可按年代与类型 / 题材组合筛选。

**记录**

- 已看 / 想看 / 进行中 / 搁置，按媒介自动切换「已读 / 想读」「已听 / 想听」。
- 0–10 分评分（0.5 步进）、短评 / 长评、心爱标记；10 分自动标为心爱。
- 「仅浏览」预览态：只在详情页和系列中可见，不计入统计、不参与同步。

**同步与补全**

- 粘贴豆瓣 Cookie / Token 登录，或填用户 ID 导入公开收藏。
- 双向同步：只有一边改动时自动合并；两边都改且不一致时进入类 Git 的三路选择（保留本地 / 采用豆瓣 / 合并）。
- 豆瓣条目标题、海报、评分以豆瓣为准；简介、演员、crew、分集、TMDB 评分由 TMDB 补充。
- IMDb GraphQL 被限流时，自动回退 Lightpanda 读取页面 JSON-LD。

**发现**

- 顶部搜索框即输即搜，JSON API 被限流时回退豆瓣 HTML 搜索页的 `window.__DATA__`。
- 不在馆藏的作品进入完整预览页，可直接标记想看 / 看过。
- 审美人格：四条轴（作者性 ↔ 类型性、情绪 ↔ 思辨、现实 ↔ 幻想、形式冒险 ↔ 经典），输出 `AERX · 暗房诗人` 这样的代码与证据。
- 推荐分数 = 相似度 × 0.72 + 口碑 × 0.22 + 媒介新鲜度 × 0.06，按媒介配额策展，可一键转为馆藏。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | nsh TSX（Web 目标），单页应用，`App.tsx` 负责状态与路由 |
| 后端 | FastAPI + Pydantic，`server/app.py` 暴露 REST |
| 存储 | SQLite（WAL），运行时库为 `data/afterglow.db` |
| 外部数据 | 豆瓣 rexxar / HTML，IMDb GraphQL，TMDB v3/v4 |
| 兜底 | Lightpanda 无头浏览器（仅用于 IMDb / 离线校验） |
| 部署形态 | 仅本机：网页 `127.0.0.1:8790`，API `127.0.0.1:8001` |

## 快速开始

### 依赖

- Python 3.9+
- [nsh CLI](https://nsh.dev/docs/installation)：`curl -fsSL https://nsh.dev/install.sh | sh`
- 可选：Lightpanda，首次运行会自动下载到 `.tools/lightpanda`

### 一键启动（推荐）

```bash
git clone https://github.com/huwuyu/afterglow-library.git
cd afterglow-library
./scripts/start.sh          # 准备依赖 → 启动 API → 启动网页 → 打开浏览器
./scripts/start.sh --stop   # 停掉脚本启动的进程
```

首次运行会创建 `.venv` 并安装依赖，随后打开 `http://127.0.0.1:8790/`。按 `Ctrl+C` 同时停止 API 与网页；macOS 也可以在 Finder 中双击 `start.command`。日志位于 `.run/logs/`，端口可用 `PORT` / `API_PORT` 覆盖（前端 `lib/api.ts` 写死 `8001`，改端口需同步）。

### 手动启动

```bash
cd afterglow-library

# 1. 后端依赖
python3 -m venv .venv
.venv/bin/pip install -r server/requirements.txt
.venv/bin/uvicorn server.app:app --host 127.0.0.1 --port 8001

# 2. 另开一个终端，启动前端
nsh run . --target web --port 8790
```

首次启动会用 `server/data/seed.json` 建立 46 件演示藏品、6 个系列和 54 个推荐候选；删除 `data/afterglow.db` 即可恢复初始演示数据。

## 豆瓣登录

豆瓣没有面向个人开发者的公开 access token，本项目提供两种方式：

1. **回填 Cookie（推荐）**：浏览器登录豆瓣 → 开发者工具 → Network → 刷新后点第一条 `www.douban.com` 文档请求 → 从 Request Headers 复制整行 `Cookie`。用户 ID 会从 `dbcl2` 或个人主页自动识别。
2. **填用户 ID**：读取公开收藏；要读取完整 / 私密收藏，需要第 1 步的登录 Cookie。

安全边界：

- 不接收豆瓣密码，不实现任何验证码绕过。
- Cookie 只写入 `.secrets/douban.json`，权限 `0600`，已 gitignore；只随 `douban.com` 请求发出。
- 退出登录会删除本地凭证；Cookie 过期后重新复制即可。
- 该能力面向**个人、非商业**的本地收藏管理，请遵守豆瓣服务条款，不要批量抓取或再分发数据。

## 数据与隐私

- 所有请求都由本机后端发起，前端只与 `127.0.0.1` 通信，没有遥测。
- 收藏、评分、评论、凭证全部落在本地 SQLite 与 `.secrets/`，默认不上传任何第三方。
- 人格与推荐是本地可解释算法，不把私人收藏发给大模型。
- `GET /api/export` 可导出完整 JSON，数据不会被锁死在这个应用里。

## API

后端自带 OpenAPI 文档：<http://127.0.0.1:8001/docs>。常用入口：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/bootstrap` | 首屏：馆藏、系列、统计、人格、设置、登录态 |
| GET | `/api/works?media_type=&status=&q=` | 筛选馆藏 |
| GET | `/api/works/{id}?enrich=1` | 作品详情，可按需补 IMDb |
| PATCH | `/api/works/{id}/entry` | 更新状态、评分、评论、心爱 |
| GET | `/api/search?q=&media_type=` | 豆瓣搜索（含 HTML 兜底） |
| POST | `/api/sync/douban` | 与豆瓣对账，返回新增 / 采纳 / 推送 / 冲突 |
| GET | `/api/profile` | 重算审美人格 |
| GET | `/api/recommendations` | 获取推荐 |
| GET | `/api/export` | 导出完整 JSON |

## 项目结构

```
afterglow-library/
├── App.tsx                 nsh 根组件 / 状态与路由
├── components/             图书馆、系列、发现、详情、搜索、导入、设置
├── lib/                    API 客户端与类型
├── server/
│   ├── app.py              FastAPI 路由
│   ├── db.py               SQLite schema / seed loader
│   ├── auth.py             豆瓣凭证（0600）
│   ├── providers/          douban / douban_write / imdb / tmdb
│   ├── services/           library / persona / recommend
│   └── data/seed.json      演示数据
├── scripts/                一键启动、种子生成、Lightpanda 安装
├── docs/research.md        同类开源项目调研
└── data/afterglow.db       运行时数据库（gitignore）
```

## 测试

```bash
# 前端：nsh 原生 headless 引擎，不启动 Chrome / Firefox（15 项）
nsh test App.test.tsx

# 类型检查
nsh check .

# 后端冒烟
curl -s http://127.0.0.1:8001/api/health
curl -s http://127.0.0.1:8001/api/bootstrap | python3 -m json.tool | head
```

## 设计取舍

- **不 fork NeoDB / Yamtrack**：它们分别覆盖「豆瓣导入 + 全媒介 + API」和「季集追踪」，但都是偏重的 Django 服务，也没有 nsh 前端与本地人格 / 推荐层。这里只复用它们验证过的产品模型。
- **不让模型参与推荐**：人格与推荐是可解释的本地算法，符合「少用 token」，也避免把私人收藏交给第三方。
- **单用户、无账号体系**：这是本地房间，不是社交网络；需要多用户时应另加认证，而不是伪装成已支持。
- **豆瓣写入是显式动作**：默认勾选但可取消，同步页会明确列出推送项与冲突项。

## 已知边界

- 豆瓣接口没有稳定性承诺，403 / 频率限制时 HTML 兜底也可能被限流；登录 Cookie 能显著提高稳定性。
- 导入默认每类最多读取 300 条，重复导入可增量补齐，不是全量同步器。
- IMDb GraphQL 使用公开页面接口，受 IMDb 使用条款约束，仅作个人参考。
- 演示数据中的评分与简介为 2026 年快照，真实数据以导入时为准。

## 开源声明

**License：MIT**。完整条款见 [LICENSE](LICENSE)。

你可以自由使用、修改、分发本项目，包括商业用途，但需保留版权声明与许可证文本。本软件按「现状」提供，不附带任何明示或暗示的担保；作者不对使用本软件造成的任何损失负责。

**数据版权**：作品元数据、封面、评分归豆瓣、IMDb、TMDB 等原平台与权利人所有。本仓库**不包含**也不授权再分发这些平台的数据库；`server/data/seed.json` 与演示封面仅用于本地界面展示。请勿使用本项目绕过平台访问限制、批量抓取或再分发数据。

**合规使用**：请遵守你所在地区法律及各平台服务条款。若将本项目部署为公开服务，数据来源与版权责任由部署者自行承担。

## 贡献

欢迎 issue 与 pull request。提交前请确保：

1. 不提交 `.env`、`.secrets/`、`data/*.db` 或任何真实 Cookie / Token；
2. 新增数据源时说明来源与使用条款；
3. `nsh test App.test.tsx` 与 `nsh check .` 通过。

## English

Afterglow is a local-first personal library for films, series and books. It imports your Douban collection, enriches it with TMDB and IMDb metadata, and keeps ratings, reviews and watch states in a single SQLite database on your machine. A transparent, fully local algorithm turns that library into a four-letter taste profile and curated recommendations — no LLM calls, no telemetry, no third-party uploads.

Requirements: Python 3.9+ and the [nsh CLI](https://nsh.dev/docs/installation). Run `./scripts/start.sh`, then open <http://127.0.0.1:8790/>. Licensed under MIT.
