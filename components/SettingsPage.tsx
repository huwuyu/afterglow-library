import { Text, View, openUrl, signal } from "nsh";
import { Input } from "nsh/base";
import { API_BASE, clearTmdbCredential, parseSources, saveTmdbCredential, tmdbStatus } from "../lib/api";
import type { Bootstrap, Settings } from "../lib/types";
import { Button, Chip, COLORS, Divider, Eyebrow, SectionTitle } from "./ui";
import { MaintenanceCard } from "./MaintenanceCard";

export function SettingsPage(props: {
  data: Bootstrap;
  onSave: (patch: any) => Promise<any>;
  onRefresh: () => Promise<any>;
  onOpenDouban: () => void;
}) {
  const name = signal(props.data.settings.display_name || "拾光的主人");
  const note = signal(props.data.settings.persona_note || "");
  const saving = signal(false);
  const message = signal("");
  const ratingSources = signal<string[]>(parseSources(props.data.settings.rating_sources));
  const actorSources = signal<string[]>(parseSources(props.data.settings.actor_sources, ["tmdb", "douban"]));
  const showRatings = signal<boolean>((props.data.settings.show_ratings || "1") !== "0");
  const showReviews = signal<boolean>((props.data.settings.show_reviews || "1") !== "0");
  const contentLanguage = signal<string>(props.data.settings.content_language === "en" ? "en" : "zh");
  const syncDouban = signal<boolean>((props.data.settings.sync_douban || "1") !== "0");
  const tmdb = signal<any>(null);
  const tmdbValue = signal("");
  const tmdbBusy = signal(false);
  const tmdbManage = signal(false);
  const tmdbMessage = signal("");
  const loadTmdb = async () => { try { tmdb.set(await tmdbStatus()); } catch {} };
  void loadTmdb();
  const saveTmdb = async () => {
    if (!tmdbValue().trim()) return;
    tmdbBusy.set(true);
    try {
      tmdb.set(await saveTmdbCredential(tmdbValue().trim()));
      tmdbValue.set("");
      tmdbManage.set(false);
      tmdbMessage.set("TMDB 凭证已保存。");
    } catch (e: any) {
      tmdbMessage.set(e?.message || "保存失败");
    } finally {
      tmdbBusy.set(false);
    }
  };

  const toggleIn = (current: string[], key: string) => current.includes(key) ? current.filter((x) => x !== key) : [...current, key];
  const derivedPersist = (ratings = ratingSources(), actors = actorSources()) => [
    ...ratings,
    ...(actors.length ? ["actors"] : []),
  ];
  const saveSourceState = async (ratings: string[], actors: string[]) => {
    await props.onSave({
      rating_sources: JSON.stringify(ratings),
      actor_sources: JSON.stringify(actors),
      persist_sources: JSON.stringify(derivedPersist(ratings, actors)),
      show_ratings: showRatings() ? "1" : "0",
      show_reviews: showReviews() ? "1" : "0",
      content_language: contentLanguage(),
      sync_douban: syncDouban() ? "1" : "0",
    });
  };
  const toggleRatingSource = (key: string) => {
    const next = toggleIn(ratingSources(), key);
    ratingSources.set(next);
    void saveSourceState(next, actorSources());
  };
  const moveRatingSource = (key: string, direction: number) => {
    const current = [...ratingSources()];
    const index = current.indexOf(key);
    if (index < 0) return;
    const target = index + direction;
    if (target < 0 || target >= current.length) return;
    [current[index], current[target]] = [current[target], current[index]];
    ratingSources.set(current);
    void saveSourceState(current, actorSources());
  };
  const dragStart = signal(0);
  const finishDrag = (key: string, dx: number) => {
    if (Math.abs(dx) > 28 && ratingSources().includes(key)) moveRatingSource(key, dx > 0 ? 1 : -1);
  };
  const RATING_META: Record<string, { label: string; color: string }> = {
    tmdb: { label: "TMDB", color: COLORS.sage },
    douban: { label: "豆瓣", color: COLORS.sage },
    imdb: { label: "IMDb", color: COLORS.amber },
    rt: { label: "烂番茄", color: COLORS.clay },
  };
  const ratingDisplayOrder = [
    ...ratingSources(),
    ...Object.keys(RATING_META).filter((key) => !ratingSources().includes(key)),
  ];
  const toggleActorSource = (key: string) => {
    const next = toggleIn(actorSources(), key);
    actorSources.set(next);
    void saveSourceState(ratingSources(), next);
  };
  const saveSources = async () => {
    saving.set(true);
    try {
      await saveSourceState(ratingSources(), actorSources());
      message.set("信息来源与显示设置已保存。");
    } catch (e: any) {
      message.set(e?.message || "保存失败");
    } finally {
      saving.set(false);
    }
  };

  const save = async () => {
    saving.set(true);
    message.set("");
    try {
      await props.onSave({ display_name: name(), persona_note: note() });
      message.set("设置已保存，人格档案已重新计算。");
    } catch (e: any) {
      message.set(e?.message || "保存失败");
    } finally {
      saving.set(false);
    }
  };

  return (
    <View class="flex-1 gap-8 p-6 md:p-9">
      <SectionTitle
        index="SETTINGS · 04"
        title="这是你的房间。"
        description="名字、注解、数据出口。所有东西都在本机，随时可以带走。"
      />

      <View class="flex-row flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#3a3125] p-5" style={{ backgroundColor: "#17140f" }}>
        <View class="gap-1.5">
          <Eyebrow color={props.data.auth.logged_in ? COLORS.sage : COLORS.amber}>DOUBAN ACCOUNT</Eyebrow>
          <View class="flex-row items-center gap-2">
            <View style={{ width: 7, height: 7, borderRadius: 7, backgroundColor: props.data.auth.logged_in ? COLORS.sage : COLORS.clay }} />
            <Text style={{ fontFamily: "Songti SC", fontSize: 22, color: COLORS.text }}>{props.data.auth.logged_in ? "豆瓣已连接" : "豆瓣未连接"}</Text>
          </View>
          <Text style={{ fontSize: 10, color: COLORS.muted }}>
            {props.data.auth.logged_in
              ? `${props.data.auth.user_name || "豆瓣用户"} · ID ${props.data.auth.user_id || "未知"} · 上次同步 ${props.data.settings.douban_last_sync ? props.data.settings.douban_last_sync.replace("T", " ").slice(0, 16) : "尚未同步"}`
              : "在设置里接入 Cookie / Token，导入收藏并双向同步。"}
          </Text>
        </View>
        <View testID="open-douban-settings" onPress={props.onOpenDouban} role="button">
          <Button label="管理连接 / 导入 / 同步" tone="line" small onPress={props.onOpenDouban} />
        </View>
      </View>

      {tmdb()?.configured && !tmdbManage() ? (
        <View class="flex-row flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#3a3125] p-5" style={{ backgroundColor: "#17140f" }}>
          <View class="gap-1.5">
            <Eyebrow color={COLORS.sage}>TMDB</Eyebrow>
            <View class="flex-row items-center gap-2">
              <View style={{ width: 7, height: 7, borderRadius: 7, backgroundColor: COLORS.sage }} />
              <Text style={{ fontFamily: "Songti SC", fontSize: 22, color: COLORS.text }}>TMDB 已连接</Text>
            </View>
            <Text style={{ fontSize: 10, color: COLORS.muted }}>
              主资料已启用 · {tmdb()?.masked || "凭证已保存"} · 只保存在本机 .secrets
            </Text>
            {tmdbMessage() ? <Text style={{ fontSize: 9, color: COLORS.sage }}>{tmdbMessage()}</Text> : null}
          </View>
          <View testID="manage-tmdb" onPress={() => tmdbManage.set(true)} role="button">
            <Button label="管理" tone="line" small onPress={() => tmdbManage.set(true)} />
          </View>
        </View>
      ) : (
        <View class="gap-3 rounded-[20px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="gap-1">
              <Eyebrow color={COLORS.sage}>TMDB</Eyebrow>
              <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>{tmdb()?.configured ? "更换 TMDB 凭证" : "TMDB 主资料"}</Text>
            </View>
            <Text style={{ fontSize: 9, color: tmdb()?.configured ? COLORS.sage : COLORS.clay }}>
              {tmdb()?.configured ? `已配置 · ${tmdb()?.masked || ""}` : "未配置"}
            </Text>
          </View>
          <Text style={{ fontSize: 9, lineHeight: 16, color: COLORS.faint }}>
            填 TMDB v4 Read Access Token（推荐）或 v3 API Key，只保存在本机 .secrets，不写进数据库。
          </Text>
          <View class="flex-row flex-wrap items-center gap-2">
            <Input
              value={tmdbValue()}
              onChange={({ value }) => tmdbValue.set(value)}
              placeholder="粘贴 TMDB Read Access Token"
              style={{ flex: 1, minWidth: 260, borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 11, color: COLORS.text, fontSize: 11, backgroundColor: "#11100d" }}
            />
            <Button label={tmdbBusy() ? "验证中…" : "保存 TMDB 凭证"} tone="line" small onPress={saveTmdb} disabled={tmdbBusy()} />
            {tmdb()?.configured ? <Button label="取消" tone="quiet" small onPress={() => tmdbManage.set(false)} /> : null}
            {tmdb()?.configured ? (
              <Button label="清除" tone="quiet" small onPress={async () => { try { tmdb.set(await clearTmdbCredential()); tmdbManage.set(true); tmdbMessage.set("已清除页面凭证，将回退 .env。"); } catch (e: any) { tmdbMessage.set(e?.message || "清除失败"); } }} />
            ) : null}
          </View>
          {tmdbMessage() ? <Text style={{ fontSize: 9, color: tmdbMessage().includes("失败") ? COLORS.clay : COLORS.sage }}>{tmdbMessage()}</Text> : null}
        </View>
      )}

      <View class="gap-4 rounded-[20px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
        <View class="flex-row flex-wrap items-center justify-between gap-3">
          <View class="gap-1">
            <Eyebrow color={COLORS.amber}>DATA SOURCES</Eyebrow>
            <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>信息来源</Text>
          </View>
          <Button label={saving() ? "保存中…" : "保存来源设置"} tone="line" small onPress={saveSources} disabled={saving()} />
        </View>
        <View class="gap-2">
          <View class="flex-row flex-wrap items-center gap-2">
            <Text style={{ fontSize: 9, color: COLORS.faint, width: 66 }}>评分来源</Text>
          <Text style={{ fontSize: 8, color: COLORS.faint }}>左右拖动 ↔ 排序</Text>
            <Each of={ratingDisplayOrder} key={(key: string) => key}>
              {(key) => (
                <View class="flex-row items-center gap-1" style={{ opacity: ratingSources().includes(key()) ? 1 : 0.45 }}>
                  <Chip label={RATING_META[key()].label} active={ratingSources().includes(key())} onPress={() => toggleRatingSource(key())} color={RATING_META[key()].color} />
                  {ratingSources().includes(key()) ? (
                    <View
                      role="button"
                      onPressDown={(e: any) => dragStart.set(Number(e?.pagePosition?.x || 0))}
                      onPressUp={(e: any) => finishDrag(key(), Number(e?.pagePosition?.x || 0) - dragStart())}
                      onPanEnd={(e: any) => finishDrag(key(), Number(e?.translation?.x || 0))}
                      style={{ paddingHorizontal: 5, paddingVertical: 2 }}
                    >
                      <Text style={{ fontSize: 11, color: COLORS.faint }}>↔</Text>
                    </View>
                  ) : null}
                </View>
              )}
            </Each>
          </View>

        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text style={{ fontSize: 9, color: COLORS.faint, width: 66 }}>演员资料来源</Text>
          <Chip label="TMDB" active={actorSources().includes("tmdb")} onPress={() => toggleActorSource("tmdb")} color={COLORS.amber} />
          <Chip label="豆瓣" active={actorSources().includes("douban")} onPress={() => toggleActorSource("douban")} color={COLORS.sage} />
          <Text style={{ fontSize: 9, color: COLORS.faint }}>TMDB 提供演员与头像；中文演员名优先豆瓣。</Text>
        </View>
        {message() ? <Text style={{ fontSize: 9, color: message().includes("失败") ? COLORS.clay : COLORS.sage }}>{message()}</Text> : null}
      </View>

      <View class="gap-4 rounded-[20px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
        <Eyebrow color={COLORS.sage}>DISPLAY & SYNC</Eyebrow>
        <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>显示与同步</Text>
        <View class="flex-row flex-wrap gap-2">
          <Chip label={showRatings() ? "评分显示：开" : "评分显示：关"} active={showRatings()} onPress={() => { showRatings.set(!showRatings()); void saveSourceState(ratingSources(), actorSources()); }} color={showRatings() ? COLORS.amber : COLORS.faint} />
          <Chip label={showReviews() ? "评价显示：开" : "评价显示：关"} active={showReviews()} onPress={() => { showReviews.set(!showReviews()); void saveSourceState(ratingSources(), actorSources()); }} color={showReviews() ? COLORS.amber : COLORS.faint} />
          <Chip label={contentLanguage() === "en" ? "内容语言：English" : "内容语言：中文"} active={true} onPress={() => { contentLanguage.set(contentLanguage() === "en" ? "zh" : "en"); void saveSourceState(ratingSources(), actorSources()); }} color={COLORS.sage} />
          <Chip label={syncDouban() ? "豆瓣同步：开" : "豆瓣同步：关"} active={syncDouban()} onPress={() => { syncDouban.set(!syncDouban()); void saveSourceState(ratingSources(), actorSources()); }} color={syncDouban() ? COLORS.sage : COLORS.faint} />
        </View>
        <Text style={{ fontSize: 9, color: COLORS.faint }}>显示控制只影响界面；豆瓣同步控制详情页「保存修改」是否默认推送豆瓣。</Text>
      </View>

      <MaintenanceCard sources={derivedPersist()} />

      <View class="flex-col xl:flex-row gap-6 items-start">
        <View class="flex-1 w-full gap-5 rounded-[22px] border border-[#3a3125] p-6" style={{ backgroundColor: "#17140f" }}>
          <Eyebrow color={COLORS.amber}>PROFILE</Eyebrow>
          <View class="gap-2">
            <Text style={{ fontSize: 10, color: COLORS.muted }}>你希望被怎么称呼</Text>
            <Input
              value={name()}
              onChange={({ value }) => name.set(value)}
              placeholder="拾光的主人"
              style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 12, color: COLORS.text, fontSize: 13, backgroundColor: "#11100d" }}
            />
          </View>
          <View class="gap-2">
            <Text style={{ fontSize: 10, color: COLORS.muted }}>给审美人格加一句注解（可选）</Text>
            <Input
              value={note()}
              onChange={({ value }) => note.set(value)}
              multiline
              placeholder="例如：我偏爱那些没有把话说满的作品。"
              style={{ minHeight: 96, borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, padding: 12, color: COLORS.text, fontSize: 12, lineHeight: 20, backgroundColor: "#11100d" }}
            />
            <Text style={{ fontSize: 9, color: COLORS.faint }}>这句话会出现在人格卡与推荐页，不参与算法评分。</Text>
          </View>
          <View class="flex-row flex-wrap items-center gap-3">
            <Button label={saving() ? "保存中…" : "保存设置"} onPress={save} disabled={saving()} />
            <Button label="重新计算人格" tone="line" small onPress={async () => { await props.onRefresh(); message.set("已重新计算。"); }} />
            {message() ? <Text style={{ fontSize: 10, color: message().includes("失败") ? COLORS.clay : COLORS.sage }}>{message()}</Text> : null}
          </View>
          <Divider />
          <View class="gap-2">
            <Eyebrow>DATA SOVEREIGNTY</Eyebrow>
            <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>
              数据库：afterglow/data/afterglow.db（SQLite，WAL）。封面缓存在 afterglow/server/static/。豆瓣凭证在 afterglow/.secrets/，权限 600，已加入 .gitignore。
            </Text>
            <View class="flex-row flex-wrap gap-2 pt-1">
              <Button label="导出全部数据 (JSON)" tone="line" small onPress={() => openUrl(API_BASE + "/api/export")} />
              <Button label="打开 API 文档" tone="ghost" small onPress={() => openUrl(API_BASE + "/docs")} />
            </View>
          </View>
        </View>

        <View class="w-full xl:w-[360px] gap-4">
          <InfoCard
            title="数据来源"
            lines={[
              "豆瓣：作品元数据 / 评分 / 收藏 / 评论",
              "IMDb：影视评分 / 简介 / 海报补充",
              "Lightpanda：非 Chromium 无头浏览器兜底",
              "前端：nsh (Native Shell) Web 目标",
            ]}
          />
          <InfoCard
            title="关于推荐"
            lines={[
              "100% 本地算法，0 次模型调用",
              "特征：类型、标签、国别、创作者、年代",
              "刻意保留 6% 的媒介新鲜度",
              "推荐项可直接转为想看 / 已看并评分",
            ]}
          />
          <InfoCard
            title="边界"
            lines={[
              "仅用于个人、非商业的本地收藏",
              "不提供豆瓣密码登录，只接收 Cookie",
              "不绕过付费墙，不批量分发数据",
              "IMDb 数据仅作个人参考",
            ]}
          />
        </View>
      </View>
    </View>
  );
}

function InfoCard(props: { title: string; lines: string[] }) {
  return (
    <View class="gap-3 rounded-[18px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
      <Eyebrow>{props.title}</Eyebrow>
      {props.lines.map((line, i) => (
        <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>· {line}</Text>
      ))}
    </View>
  );
}
