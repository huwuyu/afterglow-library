# 同类开源项目调研

调研时间：2026-11-22。目标不是找一个能直接替换的产品，而是判断「是否已有 80% 的轮子」，以及哪些产品模型值得复用。结论：**没有找到同时满足 nsh 前端、豆瓣登录/Token、IMDb 补全、个人审美人格、推荐回流这五个条件的开源项目**。最接近的是 NeoDB；本项目采用它的条目/状态/评分/评论模型，但不 fork 它的 Django/ActivityPub 服务。

## 1. NeoDB（最接近）

- 仓库：<https://github.com/neodb-social/neodb>
- 能力：图书 / 电影 / 剧集 / 音乐 / 游戏 / 播客 / 演出；想看、进行中、完成、搁置；评分、评论、标签、合集；豆瓣归档导入（经 Doufen）；REST API + OpenAPI；ActivityPub / ATProto。
- 可复用：把「作品元数据」和「用户条目」分开；多媒介统一条目；状态 + 评分 + 评论的最小模型；豆瓣导入的产品路径。
- 不直接 fork 的原因：
  - Django + PostgreSQL + ActivityPub 社交层，对一个单人本地知识库过重。
  - 没有现成的 nsh 前端。
  - 没有「审美人格 / 基于收藏的推荐」层。
  - AGPL-3.0，若做闭源分发需要额外考虑。
- 结论：**产品模型参考，代码不复制**。

## 2. Yamtrack

- 仓库：<https://github.com/FuzzyGrim/Yamtrack>
- 能力：电影、剧集、动画、漫画、游戏、图书、漫画、桌游；按季/集追踪；评分、状态、进度、重复观看、开始/结束日期、笔记；统计；从 Trakt / Simkl / MyAnimeList / AniList / Kitsu 导入。
- 可复用：剧集的「季」与「集」追踪；状态 + 进度的数据模型；统计页的信息架构。
- 不足：没有音乐；没有豆瓣导入；没有 IMDb 自动补全；Django 单体，前端与本地人格层不匹配。
- 结论：**季集追踪的参考**，不纳入依赖。

## 3. media-journal

- 仓库：<https://github.com/mihail-pop/media-journal>
- 能力：电影、剧集、动画、漫画、图书、游戏、音乐的 Web 追踪；评分、状态、笔记。
- 可复用：全媒介的统一卡片 / 筛选交互。
- 不足：数据源和导入能力弱，没有豆瓣/IMDb 管线，也没有推荐/人格。
- 结论：**UI 信息架构参考**。

## 4. 其它相关项目（边界参考）

- **BookWyrm**：联邦式读书社区，图书很强，但不覆盖影视/音乐，不适合作为底座。
- **Ryot**：Rust/GraphQL 的全媒介追踪器，工程质量高；但没有豆瓣登录和 nsh 前端，推荐能力也不是「人格卡」形态。
- **Doufen**：豆瓣归档导出工具，可作为「没有 Cookie 时的离线导入」备选；本项目当前优先做在线 Cookie/ID 导入。
- **nsh (Native Shell)**：<https://github.com/longbridge/nsh>，Rust 原生的跨平台 UI 框架，Web 目标输出 HTML/CSS。本项目选择它作为前端，是为了保留未来打包 macOS / iOS / Android 的可能，同时保持本地 Web 可运行。

## 为什么最终是「轻量自建 + 参考模型」

现有项目大多解决「多人、联邦、长期维护的媒体服务器」；本需求是「一个人的本地房间 + 豆瓣/IMDb 数据 + 可解释的审美人格 + 低 token」。把 NeoDB/Yamtrack 装起来再改，成本高于做一个 46 件演示数据、SQLite 单文件、FastAPI + nsh 的精简实现。

已复用的产品约定：

- 作品（work）与用户条目（entry）分离；条目有状态、评分、评论、心爱、进度。
- 多媒介共用一套卡片 / 筛选 / 详情，但状态文案按媒介变化（已看 / 已读 / 已听）。
- 剧集按「第 X 季」自动归组；电影三部曲、图书三部曲用 series 显式编目。
- 推荐不是「热门榜」，而是从用户已完成的藏品出发做相似度 + 质量 + 多样性的策展。

## 参考链接

- NeoDB：<https://github.com/neodb-social/neodb>
- NeoDB features：<https://github.com/neodb-social/neodb/blob/main/docs/features.md>
- Yamtrack：<https://github.com/FuzzyGrim/Yamtrack>
- media-journal：<https://github.com/mihail-pop/media-journal>
- BookWyrm：<https://github.com/bookwyrm-social/bookwyrm>
- Ryot：<https://github.com/ignisda/ryot>
- nsh：<https://github.com/longbridge/nsh>
- Lightpanda：<https://github.com/lightpanda-io/browser>
