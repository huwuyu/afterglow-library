import { Image, Scroll, Text, View, effect, signal } from "nsh";
import { Input } from "nsh/base";
import { asset, mediaLabel, seriesSeasons, statusLabel, workCast, workEpisodes, workPosters } from "../lib/api";
import type { Candidate, CastMember, Episode, Series, Work } from "../lib/types";
import { Button, ClampedText, COLORS, Cover, Eyebrow, Stars, StatusPill, mediaColor } from "./ui";

export function WorkDetail(props: {
  work: Work;
  series: Series | null;
  onBack: () => void;
  onSave: (patch: any) => Promise<void>;
  onRemove: () => Promise<void>;
  onEnrich: () => Promise<void>;
  onRefreshDetails: (persist: boolean) => Promise<any>;
  onOpen: (id: number) => void;
  onOpenSeason: (seriesId: number, seasonNumber: number) => Promise<void>;
  onPerson: (name: string) => void;
  canSync: boolean;
  doubanConnected: boolean;
  syncDefault: boolean;
  showReviews: boolean;
  ratingSources: string[];
  persistSources: string[];
}) {
  const w = props.work;
  const meta = w.metadata || {};
  const asList = (v: any): string[] => {
    if (Array.isArray(v)) return v.map((x) => String(x)).filter(Boolean);
    return v ? [String(v)] : [];
  };
  const contentLang: string = "zh";
  const L = (zh: string, en: string) => contentLang === "en" ? en : zh;
  const directors = asList(meta.directors).length ? asList(meta.directors) : (w.creators || []).length ? (w.creators || []) : asList(w.creator);
  const writers = asList(meta.writers);
  const actors = asList(meta.actors);
  const akas = Array.from(new Set([w.original_title || "", ...asList(meta.aka)].filter((x) => x && x !== w.title && /[\u4e00-\u9fff]/.test(x))));
  const countryZh: Record<string, string> = {
    "United States of America": "美国", "United States": "美国", "United Kingdom": "英国",
    "France": "法国", "Japan": "日本", "China": "中国大陆", "Hong Kong": "中国香港",
    "Taiwan": "中国台湾", "South Korea": "韩国", "Korea": "韩国", "India": "印度",
    "Germany": "德国", "Italy": "意大利", "Spain": "西班牙", "Canada": "加拿大",
    "Australia": "澳大利亚", "Thailand": "泰国", "Sweden": "瑞典", "Denmark": "丹麦",
  };
  const infoRows: { label: string; value: string; people?: string[] }[] = w.media_type === "book" ? [
    { label: L("作者", "Author"), value: (w.creators || []).join(" / ") || w.creator || "", people: (w.creators || []).length ? w.creators : asList(w.creator) },
    { label: L("出版社", "Publisher"), value: asList(meta.publisher).join(" / ") },
    { label: L("出版年", "Published"), value: asList(meta.pubdate).join(" / ") },
    { label: L("页数", "Pages"), value: asList(meta.pages).join(" / ") },
    { label: L("类型", "Genres"), value: (w.genres || []).join(" / ") },
    { label: L("又名", "Also known as"), value: akas.join(" / ") },
  ] : [
    { label: L("导演", "Director"), value: directors.join(" / "), people: directors },
    { label: L("编剧", "Writers"), value: writers.join(" / "), people: writers },
    { label: L("主演", "Cast"), value: actors.slice(0, 8).join(" / "), people: actors.slice(0, 8) },
    { label: L("类型", "Genres"), value: (w.genres || []).join(" / ") },
    { label: L("制片国家/地区", "Country"), value: (w.countries || []).map((c: string) => countryZh[c] || c).filter((c: string) => /[\u4e00-\u9fff]/.test(c)).join(" / ") },
    { label: L("语言", "Language"), value: (w.languages || []).join(" / ") },
    { label: L("上映日期", "Release"), value: asList(meta.release_dates || meta.pubdate).join(" / ") },
    { label: L("片长", "Runtime"), value: w.runtime_minutes ? `${w.runtime_minutes} ${L("分钟", "min")}` : asList(meta.durations).join(" / ") },
    { label: L("又名", "Also known as"), value: akas.join(" / ") },
  ];
  const visibleInfoRows = infoRows.filter((x) => x.value);
  const summaryMain = contentLang === "en" ? (w.summary_en || w.summary_zh || w.summary) : (w.summary_zh || w.summary_en || w.summary);
  const displayTitle = contentLang === "en" ? (w.title_en || w.original_title || w.title) : (w.title_zh || w.title);
  const hasCJK = /[\u4e00-\u9fff]/.test(summaryMain || "");
  const src = String(w.summary_source || "").toLowerCase();
  const srcLabel = src === "douban" ? (contentLang === "en" ? "Douban" : "豆瓣") : src === "tmdb" ? "TMDB" : src === "imdb" ? "IMDb" : "";
  const summaryLabel = `${contentLang === "en" ? "ENGLISH" : (hasCJK ? "中文" : "ENGLISH")}${srcLabel ? ` · ${srcLabel}` : ""}`;
  const ratingRows = props.ratingSources.map((key) => {
    if (key === "tmdb") return { key, label: "TMDB", value: w.tmdb_rating ? `${w.tmdb_rating.toFixed(1)}/10` : "" };
    if (key === "douban") return { key, label: contentLang === "en" ? "Douban" : "豆瓣", value: w.douban_rating ? `${w.douban_rating.toFixed(1)}/10` : "" };
    if (key === "imdb") return { key, label: "IMDb", value: w.imdb_rating ? `${w.imdb_rating.toFixed(1)}/10` : "" };
    return { key, label: key, value: "" };
  }).filter((x) => x.value);
  const refreshing = signal(false);
  const metaNow = w.metadata || {};
  const initialNames = metaNow.actors_zh || metaNow.actors || [];
  const initialImages = metaNow.actor_images_zh || metaNow.actor_images || {};
  const cast = signal<CastMember[]>(
    (initialNames || []).map((name: string) => ({
      name,
      image_url: initialImages[name] || "",
    })),
  );
  const castLoading = signal(false);
  const posters = signal<Record<string, string>>({});
  const posterZoom = signal(false);
  const posterFor = () => posters().zh || w.cover_url || "";
  const episodes = signal<Episode[]>([]);
  const selectedEpisode = signal<Episode | null>(null);
  const episodesLoading = signal(false);
  const autoTried = signal(false);
  const remoteSeasons = signal<any[]>([]);
  const openingSeason = signal(0);
  effect(() => {
    const series = props.series;
    if (!series) { remoteSeasons.set([]); return; }
    let live = true;
    void seriesSeasons(series.id).then((res) => { if (live) remoteSeasons.set(res.seasons || []); }).catch(() => { if (live) remoteSeasons.set([]); });
    return () => { live = false; };
  });
  // 本地已有的季和还没入库的季排成同一条时间线，外观和系列页的海报一致。
  const seasonCards = () => {
    const series = props.series;
    if (!series) return [];
    const owned = (series.works || []).map((it, idx) => ({
      number: Number(it.season_number || it.series_order || idx + 1),
      title: it.title,
      year: it.year ? String(it.year) : "",
      cover: it.cover_url || "",
      episodes: it.episodes_count || 0,
      status: it.entry && it.entry.status !== "browsed" ? statusLabel(it.media_type, it.entry.status) : "",
      workId: it.id,
      browsed: it.entry?.status === "browsed",
      remote: false,
    }));
    const ownedNumbers = new Set(owned.map((x) => x.number));
    const remote = remoteSeasons()
      .filter((s: any) => !ownedNumbers.has(Number(s.season_number)))
      .map((s: any) => ({
        number: Number(s.season_number),
        title: s.title || `${series.title} 第${s.season_number}季`,
        year: String(s.year || ""),
        cover: s.cover_url || "",
        episodes: s.episodes_count || 0,
        status: "",
        workId: 0,
        browsed: false,
        remote: true,
      }));
    return [...owned, ...remote].sort((a, b) => a.number - b.number);
  };
  const openSeason = async (seasonNumber: number) => {
    if (!props.series || openingSeason()) return;
    openingSeason.set(seasonNumber);
    try {
      await props.onOpenSeason(props.series.id, seasonNumber);
    } finally {
      openingSeason.set(0);
    }
  };
  const loadCast = async () => {
    if (!w.douban_id && !w.imdb_id) return;
    castLoading.set(true);
    try {
      const res = await workCast(w.id, "zh");
      cast.set(res.cast || []);
    } catch {
      cast.set([]);
    } finally {
      castLoading.set(false);
    }
  };
  void loadCast();

  const loadPosters = async () => {
    try {
      const res = await workPosters(w.id);
      const data = res.posters || {};
      posters.set(data);
    } catch {}
  };
  void loadPosters();

  const loadEpisodes = async () => {
    if (w.media_type !== "tv") return;
    episodesLoading.set(true);
    try {
      const res = await workEpisodes(w.id);
      const list = (res.episodes || []) as Episode[];
      episodes.set(list);
      if (list.length) selectedEpisode.set(list[0]);
    } catch {
      episodes.set([]);
    } finally {
      episodesLoading.set(false);
    }
  };
  void loadEpisodes();

  const loadFresh = async () => {
    refreshing.set(true);
    try {
      await props.onRefreshDetails(true);
    } finally {
      refreshing.set(false);
    }
  };

  effect(() => {
    const work = props.work;
    if (work.media_type === "book") return;
    const checkedAt = Date.parse(String(meta.details_checked_at || ""));
    const recentlyChecked = Number.isFinite(checkedAt) && Date.now() - checkedAt < 10 * 60 * 1000;
    const missing = !work.summary_zh || !((meta.actors || []).length) || (!work.tmdb_rating && !work.douban_rating);
    if (!autoTried() && !recentlyChecked && missing && props.persistSources.length) {
      autoTried.set(true);
      void loadFresh();
    }
  });
  return (
    <View class="flex-1" style={{ position: "relative" }}>
      <If when={posterZoom()}>
        <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 90, backgroundColor: "rgba(8,7,5,0.93)", alignItems: "center", justifyContent: "center" }} onPress={() => posterZoom.set(false)}>
          <Image src={asset(posterFor())} style={{ width: "78%", height: "86%", objectFit: "contain" }} />
          <View style={{ position: "absolute", right: 20, top: 18, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(30,26,20,0.9)" }}>
            <Text style={{ fontSize: 10, color: COLORS.text }}>关闭</Text>
          </View>
        </View>
      </If>
      <View style={{ position: "relative", overflow: "hidden" }}>
        {w.cover_url ? (
          <Image
            src={asset(w.cover_url)}
            blurRadius={36}
            style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.18 }}
          />
        ) : null}
        <View style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", backgroundImage: "linear-gradient(to bottom, rgba(15,14,12,0.45), #0f0e0c 92%)" }} />
        <View class="p-6 md:p-9 gap-6" style={{ position: "relative" }}>
          <View class="flex-row items-center justify-between">
            <Button label={contentLang === "en" ? "← Back to library" : "← 返回图书馆"} tone="quiet" small onPress={props.onBack} />
            <View class="flex-row flex-wrap items-center gap-2">
              {w.douban_id && w.media_type !== "book" ? (
                <Button label={refreshing() ? (contentLang === "en" ? "Updating…" : "更新中…") : (contentLang === "en" ? "Refresh metadata (autosave)" : "刷新资料（自动保存）")} tone="line" small onPress={loadFresh} disabled={refreshing()} />
              ) : null}
              <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>ARCHIVE #{String(w.id).padStart(4, "0")}</Text>
            </View>
          </View>

          <View class="flex-col gap-3">
            <Text style={{ width: 330, maxWidth: "100%", fontFamily: "Songti SC", fontSize: 26, lineHeight: 34, color: COLORS.text, fontWeight: "600" }}>{displayTitle}</Text>
          <View class="flex-col md:flex-row gap-8 md:gap-12 items-start">
            <View class="gap-3" style={{ width: 330, flexShrink: 0, maxWidth: "100%", position: "relative" }}>
              <View
                testID="poster-frame"
                style={{ position: "relative" }}
              >
                <Cover work={{ ...w, cover_url: posterFor() }} ratio={0.68} rounded={22} />
                <View testID="poster-zoom" onPress={() => posterZoom.set(true)} role="button" style={{ cursor: "pointer", position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 1 }} />

              </View>

            </View>

            <View class="flex-1 gap-4 min-w-0 md:pl-2">
              <View class="grid grid-cols-1 gap-y-2 rounded-[14px] border border-[#2e281f] p-4" style={{ backgroundColor: "#14110d", maxWidth: 620 }}>
                <Each of={visibleInfoRows} key={(row: any) => row.label}>
                  {(row) => (
                    <View class="flex-row gap-3" style={{ alignItems: "flex-start" }}>
                      <Text style={{ fontSize: 9, color: COLORS.faint, width: 68, flexShrink: 0, paddingTop: 2 }}>{row().label}</Text>
                      {row().people && row().people!.length ? (
                        <View class="flex-row flex-wrap gap-x-2 gap-y-1" style={{ flex: 1 }}>
                          <Each of={row().people!} key={(name: string) => name}>
                            {(name) => (
                              <Text testID={`info-person-${name()}`} onPress={() => props.onPerson(name())} style={{ fontSize: 10, lineHeight: 17, color: COLORS.amberSoft, textDecorationLine: "underline" }}>{name()}</Text>
                            )}
                          </Each>
                        </View>
                      ) : (
                        <Text style={{ fontSize: 10, lineHeight: 17, color: COLORS.muted, flex: 1 }}>{row().value}</Text>
                      )}
                    </View>
                  )}
                </Each>
                {ratingRows.length ? (
                  <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                    <Text style={{ fontSize: 9, color: COLORS.faint, width: 68, flexShrink: 0 }}>{L("评分", "Ratings")}</Text>
                    <Each of={ratingRows} key={(row: any) => row.key}>
                      {(row) => (
                        <View class="flex-row items-baseline gap-1">
                          <Text style={{ fontSize: 11, color: COLORS.text, fontWeight: "600" }}>{row().value}</Text>
                          <Text style={{ fontSize: 9, color: COLORS.faint }}>{row().label}</Text>
                        </View>
                      )}
                    </Each>
                  </View>
                ) : null}
              </View>
              <View class="gap-3 rounded-[16px] border border-[#2e281f] p-4" style={{ backgroundColor: "#14110d", maxWidth: 760 }}>
                <Eyebrow color={COLORS.amber}>STORY · 简介</Eyebrow>
                <View class="gap-1">
                  <Text style={{ fontSize: 9, color: COLORS.faint }}>{summaryLabel}</Text>
                  <ClampedText
                    testID="story-summary"
                    text={summaryMain || (contentLang === "en" ? "No synopsis." : "暂无简介。")}
                    lines={5}
                    fontSize={13}
                    lineHeight={24}
                    color="#c3b7a5"
                    fontFamily={contentLang === "en" ? "Iowan Old Style" : "Songti SC"}
                    label={contentLang === "en" ? "SYNOPSIS" : "简介"}
                  />
                </View>
              </View>

            </View>
          </View>
          </View>
        </View>
      </View>

      <View class="p-6 md:p-9 pt-2 gap-8">
        <EntryEditor work={w} lang="zh" onSave={props.onSave} onRemove={props.onRemove} canSync={props.canSync} doubanConnected={props.doubanConnected} syncDefault={props.syncDefault} showReviews={props.showReviews} />

        {episodes().length ? (
          <View class="gap-3">
            <View class="flex-row items-center justify-between">
              <Eyebrow color={COLORS.amber}>EPISODES · 分集</Eyebrow>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{episodes().length} {L("集", "episodes")} · {L("点击查看本集简介", "select an episode for its synopsis")}</Text>
            </View>
            <Scroll horizontal scrollbar={false}>
              <View class="flex-row gap-2 pb-1">
                <Each of={episodes()} key={(e: Episode) => `${e.season}-${e.episode}`}>
                  {(e) => (
                    <View
                      testID={`episode-${e().episode}`}
                      onPress={() => selectedEpisode.set(e())}
                      role="button"
                      class="gap-1 rounded-[12px] border px-4 py-3 active:opacity-70"
                      style={{ cursor: "pointer",
                        minWidth: 118,
                        flexShrink: 0,
                        borderColor: selectedEpisode()?.episode === e().episode ? COLORS.amber : "#3a3125",
                        backgroundColor: selectedEpisode()?.episode === e().episode ? "#2a2115" : "#15120e",
                      }}
                    >
                      <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>EP {String(e().episode).padStart(2, "0")}</Text>
                      <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 14, color: COLORS.text }}>{contentLang === "en" ? (e().title_en || e().title) : (e().title_zh || e().title)}</Text>
                      {e().air_date ? <Text style={{ fontSize: 9, color: COLORS.faint }}>{e().air_date}</Text> : null}
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
            {selectedEpisode() ? (
              // Fixed height: episode synopses differ by a line or two, and letting
              // the card grow pushed CAST and SEASONS up and down on every click.
              <View class="gap-3 rounded-[16px] border border-[#2e281f] p-4" style={{ backgroundColor: "#14110d", maxWidth: 760, minHeight: 168 }}>
                <View class="flex-row flex-wrap items-center justify-between gap-2">
                  <Text style={{ fontFamily: "Songti SC", fontSize: 18, color: COLORS.text }}>{L(`第 ${selectedEpisode()!.episode} 集`, `Episode ${selectedEpisode()!.episode}`)} · {contentLang === "en" ? (selectedEpisode()!.title_en || selectedEpisode()!.title) : (selectedEpisode()!.title_zh || selectedEpisode()!.title)}</Text>
                  {selectedEpisode()!.air_date ? <Text style={{ fontSize: 9, color: COLORS.faint }}>{selectedEpisode()!.air_date}</Text> : null}
                </View>
                <Text class="line-clamp-3" style={{ fontSize: 11, lineHeight: 20, color: "#b9ad9b" }}>{contentLang === "en" ? (selectedEpisode()!.summary_en || selectedEpisode()!.summary || "No synopsis for this episode.") : (selectedEpisode()!.summary_zh || selectedEpisode()!.summary || "本集暂无简介。")}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {cast().length ? (
          <View class="gap-3">
            <View class="flex-row items-center justify-between">
              <Eyebrow color={COLORS.sage}>{contentLang === "en" ? "CAST · ACTORS" : "CAST · 演员"}</Eyebrow>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{L("点击演员查看介绍与作品", "Select a cast member for bio and works")}</Text>
            </View>
            <Scroll horizontal scrollbar={false}>
              <View class="flex-row gap-5 pb-1">
                <Each of={cast()} key={(a: CastMember) => a.name}>
                  {(a) => (
                    <View
                      testID={`cast-${a().name}`}
                      onPress={() => props.onPerson(a().name)}
                      role="button"
                      class="items-center gap-2 active:opacity-70"
                      style={{ cursor: "pointer", width: 84, flexShrink: 0 }}
                    >
                      <View class="items-center justify-center rounded-full overflow-hidden" style={{ width: 72, height: 72, backgroundColor: "#2b241a", borderWidth: 1, borderColor: "#3a3125" }}>
                        {a().image_url ? (
                          <Image src={asset(a().image_url || "")} style={{ width: 72, height: 72, objectFit: "cover" }} />
                        ) : (
                          <Text style={{ fontFamily: "Songti SC", fontSize: 26, color: COLORS.amberSoft }}>{a().name.slice(0, 1)}</Text>
                        )}
                      </View>
                      <Text class="text-center line-clamp-1" style={{ fontSize: 11, color: COLORS.text, width: 84 }}>{a().name}</Text>
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
          </View>
        ) : null}


        {props.series && seasonCards().length ? (
          <View class="gap-4 border-t border-[#2c261e] pt-6">
            <View class="flex-row items-end justify-between gap-4">
              <View class="gap-1">
                <Eyebrow color={COLORS.amber}>SEASONS · 全部季</Eyebrow>
                <Text style={{ fontFamily: "Songti SC", fontSize: 26, color: COLORS.text }}>{props.series.title}</Text>
              </View>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{props.series.kind === "show" ? "季播剧集" : "系列作品"} · {seasonCards().length} 部</Text>
            </View>
            <ClampedText text={props.series.overview} lines={2} fontSize={11} lineHeight={19} label="系列简介" width={700} />
            <View class="flex-row flex-wrap gap-3">
              <Each of={seasonCards()} key={(it: any) => `season-${it.number}`}>
                {(it) => {
                  const item = it();
                  const current = !item.remote && item.workId === w.id;
                  const busy = openingSeason() === item.number;
                  return (
                    <View
                      testID={`season-${item.number}`}
                      onPress={() => { if (busy) return; if (item.workId) props.onOpen(item.workId); else void openSeason(item.number); }}
                      role="button"
                      class="gap-2 active:opacity-75"
                      style={{ cursor: "pointer", width: 120, flexShrink: 0, opacity: busy ? 0.6 : item.remote ? 0.88 : 1 }}
                    >
                      <View class="relative">
                        <Cover work={{ media_type: (props.series as Series).media_type, title: item.title, cover_url: item.cover, entry: null } as any} ratio={0.68} rounded={12} />
                        <View class="absolute left-2 top-2 h-5 w-5 items-center justify-center rounded-full" style={{ backgroundColor: "rgba(15,14,12,0.82)" }}>
                          <Text style={{ fontSize: 9, color: COLORS.amber, fontWeight: "700" }}>{item.number}</Text>
                        </View>
                        {item.remote || item.browsed ? (
                          <View class="absolute left-2 bottom-2 rounded-full px-2 py-0.5" style={{ backgroundColor: "rgba(15,14,12,0.82)" }}>
                            <Text style={{ fontSize: 9, color: COLORS.amber }}>{busy ? "打开中…" : "未入库"}</Text>
                          </View>
                        ) : null}
                        {current ? (
                          <View style={{ position: "absolute", left: -2, top: -2, right: -2, bottom: -2, borderWidth: 1, borderColor: COLORS.amber, borderRadius: 14 }} />
                        ) : null}
                      </View>
                      <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 13, color: current ? COLORS.amber : COLORS.text }}>{item.title}</Text>
                      <Text style={{ fontSize: 9, color: COLORS.faint }}>{[item.year, item.episodes ? `${item.episodes} 集` : "", item.status].filter(Boolean).join(" · ")}</Text>
                    </View>
                  );
                }}
              </Each>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}


function EntryEditor(props: { work: Work; lang?: string; onSave: (patch: any) => Promise<void>; onRemove: () => Promise<void>; canSync: boolean; doubanConnected: boolean; syncDefault: boolean; showReviews: boolean }) {
  const en = props.lang === "en";
  const status = signal(props.work.entry?.status ?? "");
  const rating = signal(props.work.entry?.rating ?? 0);
  const review = signal(props.work.entry?.review ?? "");
  const favorite = signal(!!props.work.entry?.favorite);
  const syncRemote = signal(props.syncDefault);
  const saving = signal(false);
  const removing = signal(false);
  let currentId = props.work.id;

  effect(() => {
    const w = props.work;
    if (w.id !== currentId) {
      currentId = w.id;
      status.set(w.entry?.status ?? "wish");
      rating.set(w.entry?.rating ?? 0);
      review.set(w.entry?.review ?? "");
      favorite.set(!!w.entry?.favorite);
    }
  });

  const undoOpen = signal(false);
  const saveWith = async (nextStatus: string = status(), nextRating: number = rating(), nextReview: string = review()) => {
    saving.set(true);
    try {
      await props.onSave({
        status: nextStatus,
        rating: nextRating || null,
        review: nextReview,
        favorite: favorite(),
        sync_remote: props.canSync && syncRemote(),
      });
    } finally {
      saving.set(false);
    }
  };
  const save = () => saveWith();

  return (
    <View class="rounded-[22px] border border-[#3a3125] p-5 md:p-6 gap-5" style={{ backgroundColor: "#17140f" }}>
      <View class="flex-row flex-wrap items-center justify-between gap-4">
        <View class="gap-1">
          <Eyebrow color={COLORS.amber}>YOUR MARGIN</Eyebrow>
          <Text style={{ fontFamily: "Songti SC", fontSize: 23, color: COLORS.text }}>{en ? "Your notes" : "你的批注"}</Text>
        </View>
        <View class="flex-row items-center gap-2">
          <View
            onPress={() => favorite.set(!favorite())}
            role="button"
            class="rounded-full border px-3 py-1.5"
            style={{ cursor: "pointer", borderColor: favorite() ? COLORS.clay : COLORS.line, backgroundColor: favorite() ? "#2a1714" : "transparent" }}
          >
            <Text style={{ fontSize: 10, color: favorite() ? COLORS.clay : COLORS.faint }}>{favorite() ? (en ? "♥ Favorite" : "♥ 心爱") : (en ? "♡ Favorite" : "♡ 标记心爱")}</Text>
          </View>
          {status() && status() !== "browsed" ? <StatusPill status={status()} type={props.work.media_type} /> : null}
        </View>
      </View>

      <View class="flex-row flex-wrap items-center gap-2">
        <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1, width: 40 }}>状态</Text>
        {status() === "done" ? (
          // Status is exclusive, so a watched work shows only its own state plus
          // the undo escape hatch. Offering 想看/进行中 next to 已看 reads as if
          // two states could hold at once.
          <>
            <View
              role="button"
              class="rounded-full border px-3 py-1.5"
              style={{ cursor: "pointer", borderColor: COLORS.amber, backgroundColor: COLORS.amber }}
            >
              <Text style={{ fontSize: 10, color: "#17130e" }}>{en ? "Watched" : statusLabel(props.work.media_type, "done")}</Text>
            </View>
            <View onPress={() => undoOpen.set(true)} role="button" class="px-2 py-1" style={{ cursor: "pointer" }}>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{en ? "Undo watched" : "撤销已看"}</Text>
            </View>
          </>
        ) : (
          ["wish", "doing", "done"].map((s) => (
            <View
              onPress={() => { status.set(s as any); void saveWith(s); }}
              role="button"
              class="rounded-full border px-3 py-1.5"
              style={{ cursor: "pointer",
                borderColor: status() === s ? COLORS.amber : COLORS.line,
                backgroundColor: status() === s ? COLORS.amber : "transparent",
              }}
            >
              <Text style={{ fontSize: 10, color: status() === s ? "#17130e" : COLORS.muted }}>{en ? ({wish:"想看",doing:"进行中",done:"已看"} as any)[s] : statusLabel(props.work.media_type, s)}</Text>
            </View>
          ))
        )}
      </View>

      <If when={undoOpen()}>
        <View style={{ position: "fixed", left: 0, top: 0, right: 0, bottom: 0, zIndex: 100, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(8,7,5,0.72)", padding: 20 }}>
          <View testID="undo-watched-dialog" class="gap-4 rounded-[18px] border border-[#5b4a32] p-5" style={{ width: 440, maxWidth: "100%", backgroundColor: "#1a1610", boxShadow: "0 20px 60px rgba(0,0,0,0.55)" }}>
            <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>撤销已看</Text>
            <Text style={{ fontSize: 11, lineHeight: 19, color: COLORS.amberSoft }}>
              作品会移出图书馆，只保留为「仅浏览」。评分和短评要保留，还是一起清除？
            </Text>
            <View class="flex-row flex-wrap gap-2">
              <Button label="保留评分和短评" tone="line" small onPress={() => { undoOpen.set(false); status.set("browsed"); void saveWith("browsed"); }} disabled={saving()} />
              <Button label="清除后改回" tone="line" small onPress={() => { undoOpen.set(false); status.set("browsed"); rating.set(0); review.set(""); void saveWith("browsed", 0, ""); }} disabled={saving()} />
              <Button label="取消" tone="quiet" small onPress={() => undoOpen.set(false)} />
            </View>
          </View>
        </View>
      </If>

      <View class="flex-row flex-wrap items-center gap-5">
        <View class="gap-1">
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>{en ? "Your rating" : "你的评分"}</Text>
          <View class="flex-row items-center gap-2">
            <Stars value={rating()} size={22} onPick={(v) => rating.set(v)} />
            <View onPress={() => rating.set(Math.max(0, rating() - 0.5))} role="button" class="rounded-full border border-[#3d3427] px-2 py-1" style={{ cursor: "pointer" }}>
              <Text style={{ fontSize: 9, color: COLORS.muted }}>−0.5</Text>
            </View>
            <Text style={{ fontFamily: "Iowan Old Style", fontSize: 20, color: rating() ? COLORS.amber : COLORS.faint }}>
              {rating() ? rating().toFixed(1) : "—"}
            </Text>
            <View onPress={() => rating.set(Math.min(10, rating() + 0.5))} role="button" class="rounded-full border border-[#3d3427] px-2 py-1" style={{ cursor: "pointer" }}>
              <Text style={{ fontSize: 9, color: COLORS.muted }}>+0.5</Text>
            </View>
            {rating() ? (
              <View onPress={() => rating.set(0)} role="button" class="px-1.5 py-1" style={{ cursor: "pointer" }}>
                <Text style={{ fontSize: 9, color: COLORS.faint }}>清除</Text>
              </View>
            ) : null}
          </View>
        </View>
        <View class="flex-1" />
        <Text style={{ fontSize: 9, color: COLORS.faint }}>{en ? "10-point scale · left half 0.5 / right half 1" : "10 分制 · 星星左半 0.5 / 右半 1 分"}</Text>
      </View>

      <If when={props.showReviews}>
        <View class="gap-2">
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>{en ? "REVIEW / NOTES" : "短评 / 笔记"}</Text>
          <Input
            value={review()}
            onChange={({ value }) => review.set(value)}
            multiline
            placeholder={en ? "Write something that belongs only to you…" : "写下一句只属于你的话…"}
            style={{
              minHeight: 92,
              borderWidth: 1,
              borderColor: COLORS.line,
              borderRadius: 14,
              padding: 13,
              color: COLORS.text,
              fontSize: 12,
              lineHeight: 20,
              backgroundColor: "#12100d",
            }}
          />
        </View>
      </If>

      <View class="flex-row flex-wrap items-center justify-between gap-3">
        <View class="flex-row flex-wrap items-center gap-3">
          <Button label={saving() ? (en ? "Saving…" : "保存中…") : (en ? "Save changes" : "保存修改")} onPress={save} disabled={saving()} />
          {props.canSync ? (
            <View
              onPress={() => syncRemote.set(!syncRemote())}
              role="button"
              class="flex-row items-center gap-2 rounded-full border px-3 py-1.5"
              style={{ cursor: "pointer", borderColor: syncRemote() ? COLORS.sage : COLORS.line, backgroundColor: syncRemote() ? "#1d2a24" : "transparent" }}
            >
              <Text style={{ fontSize: 9, color: syncRemote() ? COLORS.sage : COLORS.faint }}>{syncRemote() ? (en ? "✓ Also sync to Douban" : "✓ 同时同步到豆瓣") : (en ? "Local only" : "仅保存本地")}</Text>
            </View>
          ) : (
            <Text style={{ fontSize: 9, color: COLORS.faint }}>
              {props.doubanConnected
                ? (en ? "No Douban entry for this title; saved locally" : "这部作品没有豆瓣条目，仅保存本地")
                : (en ? "Douban is not connected; local only" : "豆瓣未连接，仅保存本地")}
            </Text>
          )}
        </View>
        <View
          onPress={async () => { removing.set(true); try { await props.onRemove(); } finally { removing.set(false); } }}
          role="button"
          class="px-2 py-1"
        >
          <Text style={{ fontSize: 9, color: COLORS.clay }}>{removing() ? (en ? "Removing…" : "移除中…") : (en ? "Remove from library" : "从图书馆移除")}</Text>
        </View>
      </View>
    </View>
  );
}

export function RecommendationDetail(props: {
  rec: any;
  profileName: string;
  onBack: () => void;
  onSave: (status: string) => Promise<void> | void;
}) {
  const c: Candidate = props.rec.work;
  const color = mediaColor(c.media_type);
  return (
    <View class="flex-1 p-6 md:p-9 gap-6">
      <Button label="← 返回发现" tone="quiet" small onPress={props.onBack} />
      <View class="flex-col md:flex-row gap-8 items-start">
        <View style={{ width: 250, flexShrink: 0 }}>
          <Cover work={{ ...c, entry: null } as any} ratio={0.68} rounded={18} />
        </View>
        <View class="flex-1 gap-4 min-w-0">
          <View class="flex-row items-center gap-2">
            <Eyebrow color={color}>{`CURATED · ${Math.round(props.rec.score)}% MATCH`}</Eyebrow>
            <Text style={{ fontSize: 9, color: COLORS.faint }}>{mediaLabel(c.media_type)}</Text>
          </View>
          <Text style={{ fontFamily: "Songti SC", fontSize: 32, lineHeight: 40, color: COLORS.text, fontWeight: "600" }}>{c.title}</Text>
          <Text style={{ fontSize: 12, color: COLORS.muted }}>{[c.year, c.creator].filter(Boolean).join("  ·  ")}</Text>
          <View class="flex-row flex-wrap items-center gap-4">
            {c.douban_rating ? <Text style={{ fontSize: 11, color: COLORS.sage }}>豆瓣 {c.douban_rating.toFixed(1)}</Text> : null}
            {c.imdb_rating ? <Text style={{ fontSize: 11, color: COLORS.amber }}>IMDb {c.imdb_rating.toFixed(1)}</Text> : null}
            <Text style={{ fontSize: 9, color: COLORS.faint }}>{c.douban_id ? `DOUBAN ${c.douban_id}` : "LOCAL CURATION"}</Text>
          </View>
          <View class="flex-row flex-wrap gap-2">
            <Each of={c.genres || []} key={(g: string) => g}>
              {(g) => (
                <View class="rounded-full border border-[#3e3528] px-2.5 py-1">
                  <Text style={{ fontSize: 9, color: COLORS.muted }}>{g()}</Text>
                </View>
              )}
            </Each>
          </View>
          <Text style={{ fontSize: 13, lineHeight: 24, color: "#c3b7a5", maxWidth: 760 }}>{c.summary || "暂无简介。"}</Text>
          <View class="gap-2 rounded-[16px] border border-[#493d2a] p-4" style={{ backgroundColor: "#211b13" }}>
            <Eyebrow color={COLORS.amber}>WHY THIS ONE</Eyebrow>
            <Text style={{ fontSize: 12, lineHeight: 21, color: COLORS.amberSoft }}>{props.rec.reason}</Text>
            <Text style={{ fontSize: 9, color: COLORS.faint }}>由 {props.profileName} 的审美向量推断，不是广告，也不是热榜。</Text>
          </View>
          <View class="flex-row flex-wrap gap-2 pt-1">
            <Button label="＋ 加入想看" onPress={() => props.onSave("wish")} />
            <Button label="✓ 已看过" tone="line" onPress={() => props.onSave("done")} />
          </View>
        </View>
      </View>
    </View>
  );
}
