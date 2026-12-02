import { Text, View, effect, openUrl, signal } from "nsh";
import { Input } from "nsh/base";
import { API_BASE, clearTmdbCredential, parseSources, saveTmdbCredential, tmdbStatus } from "../lib/api";
import type { Bootstrap, Settings, SyncResult } from "../lib/types";
import { Button, Chip, COLORS, Divider, Eyebrow, SectionTitle } from "./ui";
import { MaintenanceCard } from "./MaintenanceCard";

export function SettingsPage(props: {
  data: Bootstrap;
  onSave: (patch: any) => Promise<any>;
  onRefresh: () => Promise<any>;
  onOpenDouban: () => void;
  onSync: () => void;
  syncing: boolean;
  syncResult: SyncResult | null;
}) {
  const name = signal(props.data.settings.display_name || "拾光的主人");
  const note = signal(props.data.settings.persona_note || "");
  const saving = signal(false);
  const message = signal("");
  const ratingSources = signal<string[]>(parseSources(props.data.settings.rating_sources));
  const actorSources = signal<string[]>(parseSources(props.data.settings.actor_sources, ["tmdb", "douban"]));
  const showRatings = signal<boolean>((props.data.settings.show_ratings || "1") !== "0");
  const showReviews = signal<boolean>((props.data.settings.show_reviews || "1") !== "0");
  const hoverDelay = signal<string>(props.data.settings.hover_delay || "1");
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
  const en = false;
  const L = (zh: string, text: string) => en ? text : zh;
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
      hover_delay: hoverDelay(),
      content_language: "zh",
      sync_douban: syncDouban() ? "1" : "0",
    });
  };
  const toggleRatingSource = (key: string) => {
    const next = toggleIn(ratingSources(), key);
    ratingSources.set(next);
    void saveSourceState(next, actorSources());
  };
  const RATING_META: Record<string, { label: string; color: string }> = {
    tmdb: { label: "TMDB", color: COLORS.sage },
    douban: { label: "豆瓣", color: COLORS.sage },
    imdb: { label: "IMDb", color: COLORS.amber },
  };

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
        title={L("这是你的房间。", "This is your room.")}
        description={L("名字、注解、数据出口。所有东西都在本机，随时可以带走。", "Your name, your notes, your data exits. Everything is local and portable.")}
      />

      <View class="flex-row flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#3a3125] p-5" style={{ backgroundColor: "#17140f" }}>
        <View class="gap-1.5">
          <Eyebrow color={props.data.auth.logged_in ? COLORS.sage : COLORS.amber}>DOUBAN ACCOUNT</Eyebrow>
          <View class="flex-row items-center gap-2">
            <View style={{ width: 7, height: 7, borderRadius: 7, backgroundColor: props.data.auth.logged_in ? COLORS.sage : COLORS.clay }} />
            <Text style={{ fontFamily: "Songti SC", fontSize: 22, color: COLORS.text }}>{props.data.auth.logged_in ? L("豆瓣已连接", "Douban connected") : L("豆瓣未连接", "Douban not connected")}</Text>
          </View>
          <Text style={{ fontSize: 10, color: COLORS.muted }}>
            {props.data.auth.logged_in
              ? `${props.data.auth.user_name || L("豆瓣用户", "Douban user")} · ID ${props.data.auth.user_id || L("未知", "unknown")} · ${L("上次同步", "last sync")} ${props.data.settings.douban_last_sync ? props.data.settings.douban_last_sync.replace("T", " ").slice(0, 16) : L("尚未同步", "never")}`
              : L("在设置里接入 Cookie / Token，导入收藏并双向同步。", "Connect a Cookie / Token to import and sync your collection.")}
          </Text>
        </View>
        <View class="gap-2" style={{ alignItems: "flex-end" }}>
          <View class="flex-row items-center gap-2">
            <Button label={props.syncing ? L("同步中…", "Syncing…") : L("立即同步", "Sync now")} small onPress={props.onSync} disabled={props.syncing} />
            <View testID="open-douban-settings" onPress={props.onOpenDouban} role="button" style={{ cursor: "pointer" }}>
              <Button label={L("管理 / 导入", "Manage / Import")} tone="line" small onPress={props.onOpenDouban} />
            </View>
          </View>
          {(props.syncResult?.conflicts.length ?? 0) + (props.syncResult?.removed?.length ?? 0) > 0 ? (
            <View onPress={props.onOpenDouban} role="button" style={{ cursor: "pointer" }}>
              <Text style={{ fontSize: 9, color: COLORS.clay }}>
                {L("有 ", " ")}{(props.syncResult?.conflicts.length ?? 0) + (props.syncResult?.removed?.length ?? 0)}{L(" 条需要确认 · 去对账 →", " items need a decision →")}
              </Text>
            </View>
          ) : (
            <Text style={{ fontSize: 9, color: COLORS.faint }}>{L("只读取收藏列表（约 10–15 秒），只有差异会写回", "Reads the list (~10–15s), writes only differences")}</Text>
          )}
        </View>
      </View>

      {tmdb()?.configured && !tmdbManage() ? (
        <View class="flex-row flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#3a3125] p-5" style={{ backgroundColor: "#17140f" }}>
          <View class="gap-1.5">
            <Eyebrow color={COLORS.sage}>TMDB</Eyebrow>
            <View class="flex-row items-center gap-2">
              <View style={{ width: 7, height: 7, borderRadius: 7, backgroundColor: COLORS.sage }} />
              <Text style={{ fontFamily: "Songti SC", fontSize: 22, color: COLORS.text }}>{L("TMDB 已连接", "TMDB connected")}</Text>
            </View>
            <Text style={{ fontSize: 10, color: COLORS.muted }}>
              {L("主资料已启用", "Primary metadata enabled")} · {tmdb()?.masked || L("凭证已保存", "credential saved")} · {L("只保存在本机 .secrets", "local .secrets only")}
            </Text>
            {tmdbMessage() ? <Text style={{ fontSize: 9, color: COLORS.sage }}>{tmdbMessage()}</Text> : null}
          </View>
          <View testID="manage-tmdb" onPress={() => tmdbManage.set(true)} role="button" style={{ cursor: "pointer" }}>
            <Button label={L("管理", "Manage")} tone="line" small onPress={() => tmdbManage.set(true)} />
          </View>
        </View>
      ) : (
        <View class="gap-3 rounded-[20px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="gap-1">
              <Eyebrow color={COLORS.sage}>TMDB</Eyebrow>
              <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>{tmdb()?.configured ? L("更换 TMDB 凭证", "Replace TMDB credential") : L("TMDB 主资料", "TMDB primary metadata")}</Text>
            </View>
            <Text style={{ fontSize: 9, color: tmdb()?.configured ? COLORS.sage : COLORS.clay }}>
              {tmdb()?.configured ? `${L("已配置", "configured")} · ${tmdb()?.masked || ""}` : L("未配置", "not configured")}
            </Text>
          </View>
          <Text style={{ fontSize: 9, lineHeight: 16, color: COLORS.faint }}>
            {L("填 TMDB v4 Read Access Token（推荐）或 v3 API Key，只保存在本机 .secrets，不写进数据库。", "Use a TMDB v4 Read Access Token (recommended) or v3 API key. Stored only in local .secrets.")}
          </Text>
          <View class="flex-row flex-wrap items-center gap-2">
            <Input
              value={tmdbValue()}
              onChange={({ value }) => tmdbValue.set(value)}
              placeholder={L("粘贴 TMDB Read Access Token", "Paste TMDB Read Access Token")}
              style={{ flex: 1, minWidth: 260, borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 11, color: COLORS.text, fontSize: 11, backgroundColor: "#11100d" }}
            />
            <Button label={tmdbBusy() ? L("验证中…", "Validating…") : L("保存 TMDB 凭证", "Save TMDB credential")} tone="line" small onPress={saveTmdb} disabled={tmdbBusy()} />
            {tmdb()?.configured ? <Button label={L("取消", "Cancel")} tone="quiet" small onPress={() => tmdbManage.set(false)} /> : null}
            {tmdb()?.configured ? (
              <Button label={L("清除", "Clear")} tone="quiet" small onPress={async () => { try { tmdb.set(await clearTmdbCredential()); tmdbManage.set(true); tmdbMessage.set("已清除页面凭证，将回退 .env。"); } catch (e: any) { tmdbMessage.set(e?.message || "清除失败"); } }} />
            ) : null}
          </View>
          {tmdbMessage() ? <Text style={{ fontSize: 9, color: tmdbMessage().includes("失败") ? COLORS.clay : COLORS.sage }}>{tmdbMessage()}</Text> : null}
        </View>
      )}

      <View class="gap-4 rounded-[20px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
        <View class="flex-row flex-wrap items-center justify-between gap-3">
          <View class="gap-1">
            <Eyebrow color={COLORS.amber}>DATA SOURCES</Eyebrow>
            <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>{L("信息来源", "Information sources")}</Text>
          </View>
          <Button label={saving() ? L("保存中…", "Saving…") : L("保存来源设置", "Save sources")} tone="line" small onPress={saveSources} disabled={saving()} />
        </View>
        <View class="gap-2">
          <View class="flex-row flex-wrap items-center gap-2">
            <Text style={{ fontSize: 9, color: COLORS.faint, width: 66 }}>{L("评分来源", "Ratings")}</Text>
            <Each of={["tmdb", "douban", "imdb"]} key={(key: string) => key}>
              {(key) => (
                <Chip label={RATING_META[key()].label} active={ratingSources().includes(key())} onPress={() => toggleRatingSource(key())} color={RATING_META[key()].color} />
              )}
            </Each>
          </View>

        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text style={{ fontSize: 9, color: COLORS.faint, width: 66 }}>{L("演员资料来源", "Cast sources")}</Text>
          <Chip label="TMDB" active={actorSources().includes("tmdb")} onPress={() => toggleActorSource("tmdb")} color={COLORS.amber} />
          <Chip label="豆瓣" active={actorSources().includes("douban")} onPress={() => toggleActorSource("douban")} color={COLORS.sage} />
          <Text style={{ fontSize: 9, color: COLORS.faint }}>{L("TMDB 提供演员与头像；中文演员名优先豆瓣。", "TMDB provides cast and portraits; Douban supplies Chinese names first.")}</Text>
        </View>
        {message() ? <Text style={{ fontSize: 9, color: message().includes("失败") ? COLORS.clay : COLORS.sage }}>{message()}</Text> : null}
      </View>

      <View class="gap-4 rounded-[20px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
        <Eyebrow color={COLORS.sage}>DISPLAY & SYNC</Eyebrow>
        <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>{L("显示与同步", "Display & sync")}</Text>
        <View class="flex-row flex-wrap gap-2">
          <Chip label={showRatings() ? L("评分显示：开", "Ratings: on") : L("评分显示：关", "Ratings: off")} active={showRatings()} onPress={() => { showRatings.set(!showRatings()); void saveSourceState(ratingSources(), actorSources()); }} color={showRatings() ? COLORS.amber : COLORS.faint} />
          <Chip label={showReviews() ? L("评价显示：开", "Reviews: on") : L("评价显示：关", "Reviews: off")} active={showReviews()} onPress={() => { showReviews.set(!showReviews()); void saveSourceState(ratingSources(), actorSources()); }} color={showReviews() ? COLORS.amber : COLORS.faint} />
          <Chip label={syncDouban() ? L("豆瓣同步：开", "Douban sync: on") : L("豆瓣同步：关", "Douban sync: off")} active={syncDouban()} onPress={() => { syncDouban.set(!syncDouban()); void saveSourceState(ratingSources(), actorSources()); }} color={syncDouban() ? COLORS.sage : COLORS.faint} />
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text style={{ fontSize: 9, color: COLORS.faint }}>简介停留</Text>
          <Input
            value={hoverDelay()}
            onChange={({ value }) => hoverDelay.set(value.replace(/[^0-9.]/g, ""))}
            placeholder="1"
            style={{ width: 54, borderWidth: 1, borderColor: COLORS.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, color: COLORS.text, fontSize: 11, backgroundColor: "#11100d" }}
          />
          <Text style={{ fontSize: 9, color: COLORS.faint }}>秒后显示简介</Text>
        </View>
        <Text style={{ fontSize: 9, color: COLORS.faint }}>{L("显示控制只影响界面；豆瓣同步控制详情页「保存修改」是否默认推送豆瓣。", "Display options affect the UI only; Douban sync controls whether detail edits are pushed by default.")}</Text>
      </View>

      <MaintenanceCard sources={derivedPersist()} lang={en ? "en" : "zh"} />

      <View class="flex-col xl:flex-row gap-6 items-start">
        <View class="flex-1 w-full gap-5 rounded-[22px] border border-[#3a3125] p-6" style={{ backgroundColor: "#17140f" }}>
          <Eyebrow color={COLORS.amber}>PROFILE</Eyebrow>
          <View class="gap-2">
            <Text style={{ fontSize: 10, color: COLORS.muted }}>{L("你希望被怎么称呼", "What should we call you?")}</Text>
            <Input
              value={name()}
              onChange={({ value }) => name.set(value)}
              placeholder={L("拾光的主人", "Keeper of Afterglow")}
              style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 12, color: COLORS.text, fontSize: 13, backgroundColor: "#11100d" }}
            />
          </View>
          <View class="gap-2">
            <Text style={{ fontSize: 10, color: COLORS.muted }}>{L("给审美人格加一句注解（可选）", "Add a note to your taste persona (optional)")}</Text>
            <Input
              value={note()}
              onChange={({ value }) => note.set(value)}
              multiline
              placeholder={L("例如：我偏爱那些没有把话说满的作品。", "e.g. I prefer works that leave something unsaid.")}
              style={{ minHeight: 96, borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, padding: 12, color: COLORS.text, fontSize: 12, lineHeight: 20, backgroundColor: "#11100d" }}
            />
            <Text style={{ fontSize: 9, color: COLORS.faint }}>{L("这句话会出现在人格卡与推荐页，不参与算法评分。", "This appears on your persona and discovery pages; it does not affect scoring.")}</Text>
          </View>
          <View class="flex-row flex-wrap items-center gap-3">
            <Button label={saving() ? L("保存中…", "Saving…") : L("保存设置", "Save settings")} onPress={save} disabled={saving()} />
            {message() ? <Text style={{ fontSize: 10, color: message().includes("失败") ? COLORS.clay : COLORS.sage }}>{message()}</Text> : null}
          </View>
          <Divider />
          <View class="gap-2">
            <Eyebrow>DATA SOVEREIGNTY</Eyebrow>
            <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>
              数据库：afterglow/data/afterglow.db（SQLite，WAL）。封面缓存在 afterglow/server/static/。豆瓣凭证在 afterglow/.secrets/，权限 600，已加入 .gitignore。
            </Text>
            <View class="flex-row flex-wrap gap-2 pt-1">
              <Button label={L("导出全部数据 (JSON)", "Export all data (JSON)")} tone="line" small onPress={() => openUrl(API_BASE + "/api/export")} />
              <Button label={L("打开 API 文档", "Open API docs")} tone="ghost" small onPress={() => openUrl(API_BASE + "/docs")} />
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
