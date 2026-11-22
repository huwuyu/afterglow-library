import { Image, Scroll, Text, View, effect, signal } from "nsh";
import { Input } from "nsh/base";
import { asset, mediaLabel, statusLabel, workCast, workEpisodes, workPosters, workSourceBundle, workSources } from "../lib/api";
import type { Candidate, CastMember, Episode, Series, Work } from "../lib/types";
import { Button, Chip, COLORS, Cover, Eyebrow, Stars, StatusPill, mediaColor } from "./ui";

function SourcePanel(props: { work: Work; source: string; data: any; loading: boolean; lang: string; onPerson: (name: string) => void }) {
  const d = props.data;
  const summaries = d?.summaries || [];
  const summary = summaries.find((x: any) => x.lang === props.lang) || summaries[0];
  const rating = (d?.ratings || [])[0];
  const credits = (d?.credits || []).filter((x: any) => x.role === "cast");
  const images = d?.images || [];
  const poster = images.find((x: any) => x.kind === "poster" && x.lang === props.lang) || images.find((x: any) => x.kind === "poster");
  return (
    <View class="gap-4 rounded-[18px] border border-[#3a3125] p-5" style={{ backgroundColor: "#17140f" }}>
      <View class="flex-row flex-wrap items-center justify-between gap-2">
        <View class="gap-1">
          <Eyebrow color={COLORS.sage}>{`SOURCE · ${props.source.toUpperCase()}`}</Eyebrow>
          <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>来源原始资料</Text>
        </View>
        <Text style={{ fontSize: 9, color: d?.source?.status === "ok" ? COLORS.sage : COLORS.clay }}>
          {d?.source?.status || (props.loading ? "读取中…" : "未获取")}
        </Text>
      </View>
      {props.loading ? <Text style={{ fontSize: 10, color: COLORS.muted }}>正在读取该来源…</Text> : null}
      {!props.loading && d ? (
        <View class="flex-row flex-wrap gap-5 items-start">
          {poster ? <View style={{ width: 150, flexShrink: 0 }}><Image src={asset(poster.url)} style={{ width: 150, height: 210, objectFit: "cover", borderRadius: 12 }} /></View> : null}
          <View class="flex-1 gap-3 min-w-0" style={{ minWidth: 280 }}>
            <Text style={{ fontFamily: "Songti SC", fontSize: 22, color: COLORS.text }}>{props.work.title}</Text>
            {rating ? <Text style={{ fontSize: 11, color: COLORS.amber }}>{String(rating.source).toUpperCase()} {rating.scale === 100 ? `${Math.round(rating.score)}%` : Number(rating.score).toFixed(1)}</Text> : <Text style={{ fontSize: 10, color: COLORS.faint }}>该来源没有评分</Text>}
            <Text style={{ fontSize: 11, lineHeight: 20, color: "#b9ad9b" }}>{summary?.text || "该来源没有简介。"}</Text>
            {credits.length ? (
              <View class="flex-row flex-wrap gap-2">
                <Each of={credits.slice(0, 10)} key={(c: any) => `${c.role}-${c.name}`}>
                  {(c) => (
                    <View onPress={() => props.onPerson(c().name)} role="button" class="rounded-full border border-[#3a3125] px-3 py-1.5 active:bg-[#211b14]">
                      <Text style={{ fontSize: 10, color: COLORS.amberSoft }}>{c().name}</Text>
                    </View>
                  )}
                </Each>
              </View>
            ) : <Text style={{ fontSize: 9, color: COLORS.faint }}>该来源没有演员资料。</Text>}
          </View>
        </View>
      ) : null}
    </View>
  );
}


export function WorkDetail(props: {
  work: Work;
  series: Series | null;
  onBack: () => void;
  onSave: (patch: any) => Promise<void>;
  onRemove: () => Promise<void>;
  onEnrich: () => Promise<void>;
  onRefreshDetails: (persist: boolean) => Promise<any>;
  onOpen: (id: number) => void;
  onPerson: (name: string) => void;
  canSync: boolean;
  syncDefault: boolean;
  showReviews: boolean;
  contentLanguage: string;
  ratingSources: string[];
  persistSources: string[];
}) {
  const w = props.work;
  const color = mediaColor(w.media_type);
  const meta = w.metadata || {};
  const asList = (v: any): string[] => {
    if (Array.isArray(v)) return v.map((x) => String(x)).filter(Boolean);
    return v ? [String(v)] : [];
  };
  const directors = asList(meta.directors).length ? asList(meta.directors) : (w.creators || []).length ? (w.creators || []) : asList(w.creator);
  const writers = asList(meta.writers);
  const actors = asList(meta.actors);
  const akas = Array.from(new Set([w.original_title || "", ...asList(meta.aka)].filter((x) => x && x !== w.title)));
  const infoRows: { label: string; value: string; people?: string[] }[] = w.media_type === "book" ? [
    { label: "作者", value: (w.creators || []).join(" / ") || w.creator || "", people: (w.creators || []).length ? w.creators : asList(w.creator) },
    { label: "出版社", value: asList(meta.publisher).join(" / ") },
    { label: "出版年", value: asList(meta.pubdate).join(" / ") },
    { label: "页数", value: asList(meta.pages).join(" / ") },
    { label: "类型", value: (w.genres || []).join(" / ") },
    { label: "又名", value: akas.join(" / ") },
  ] : [
    { label: "导演", value: directors.join(" / "), people: directors },
    { label: "编剧", value: writers.join(" / "), people: writers },
    { label: "主演", value: actors.slice(0, 8).join(" / "), people: actors.slice(0, 8) },
    { label: "类型", value: (w.genres || []).join(" / ") },
    { label: "制片国家/地区", value: (w.countries || []).join(" / ") },
    { label: "语言", value: (w.languages || []).join(" / ") },
    { label: "上映日期", value: asList(meta.release_dates || meta.pubdate).join(" / ") },
    { label: "片长", value: w.runtime_minutes ? `${w.runtime_minutes} 分钟` : asList(meta.durations).join(" / ") },
    { label: "又名", value: akas.join(" / ") },
  ];
  const visibleInfoRows = infoRows.filter((x) => x.value);
  const contentLang = props.contentLanguage === "en" ? "en" : "zh";
  const summaryMain = contentLang === "en" ? (w.summary_en || w.summary_zh || w.summary) : (w.summary_zh || w.summary_en || w.summary);
  const summaryLabel = contentLang === "en" ? "ENGLISH · IMDb" : "中文 · 豆瓣";
  const ratingRows = [
    { key: "douban", label: "豆瓣", value: w.douban_rating ? `${w.douban_rating.toFixed(1)}/10` : "" },
    { key: "imdb", label: "IMDb", value: w.imdb_rating ? `${w.imdb_rating.toFixed(1)}/10` : "" },
    { key: "rt", label: "烂番茄", value: w.rt_rating ? `${Math.round(w.rt_rating)}%` : "" },
  ].filter((x) => x.value && props.ratingSources.includes(x.key));
  const refreshing = signal(false);
  const cast = signal<CastMember[]>([]);
  const castLoading = signal(false);
  const posters = signal<Record<string, string>>({});
  const posterLang = signal<"zh" | "en">("zh");
  const sourceTab = signal("main");
  const sourceRows = signal<any[]>([]);
  const sourceData = signal<any>(null);
  const sourceLoading = signal(false);
  const episodes = signal<Episode[]>([]);
  const selectedEpisode = signal<Episode | null>(null);
  const episodesLoading = signal(false);
  const autoTried = signal(false);
  const loadCast = async () => {
    if (!w.douban_id && !w.imdb_id) return;
    castLoading.set(true);
    try {
      const res = await workCast(w.id, props.contentLanguage === "en" ? "en" : "zh");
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
      if (!data.zh && data.en) posterLang.set("en");
    } catch {}
  };
  void loadPosters();

  const loadSources = async () => {
    try {
      const res = await workSources(w.id);
      sourceRows.set(res.sources || []);
    } catch {}
  };
  void loadSources();

  const openSourceTab = async (source: string) => {
    sourceTab.set(source);
    if (source === "main") return;
    sourceLoading.set(true);
    sourceData.set(null);
    try {
      const res = await workSourceBundle(w.id, source, props.contentLanguage === "en" ? "en" : "zh");
      sourceData.set(res);
    } catch (e: any) {
      sourceData.set({ source: { source, status: "error", error_message: e?.message || "读取失败" }, summaries: [], credits: [], ratings: [], images: [] });
    } finally {
      sourceLoading.set(false);
    }
  };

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
    const hasActors = !!((work.metadata && work.metadata.actors) || []).length;
    const sources = props.persistSources;
    if (work.media_type === "book") return;
    const needZh = sources.includes("douban") && !work.summary_zh;
    const needEn = sources.includes("imdb") && !work.summary_en;
    const needActors = sources.includes("actors") && !hasActors;
    const needRt = sources.includes("rt") && !work.rt_rating;
    const checkedAt = Date.parse(String(meta.details_checked_at || ""));
    const recentlyChecked = Number.isFinite(checkedAt) && Date.now() - checkedAt < 10 * 60 * 1000;
    if (!autoTried() && !recentlyChecked && work.douban_id && (needZh || needEn || needActors || needRt)) {
      autoTried.set(true);
      void loadFresh();
    }
  });
  return (
    <View class="flex-1">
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
            <Button label="← 返回图书馆" tone="quiet" small onPress={props.onBack} />
            <View class="flex-row flex-wrap items-center gap-2">
              {w.douban_id && w.media_type !== "book" ? (
                <Button label={refreshing() ? "更新中…" : "刷新资料（自动保存）"} tone="line" small onPress={loadFresh} disabled={refreshing()} />
              ) : null}
              {w.media_type === "movie" || w.media_type === "tv" ? (
                <Button label="补全 IMDb" tone="line" small onPress={props.onEnrich} />
              ) : null}
              <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>ARCHIVE #{String(w.id).padStart(4, "0")}</Text>
            </View>
          </View>

          {sourceRows().length ? (
            <View class="gap-3">
              <View class="flex-row flex-wrap items-center gap-2">
                <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1.4 }}>来源</Text>
                <Chip label="主资料" active={sourceTab() === "main"} onPress={() => openSourceTab("main")} color={COLORS.amber} />
                <Each of={sourceRows().filter((row: any) => w.media_type === "book" ? row.source === "douban" : true)} key={(row: any) => row.source}>
                  {(row) => (
                    <Chip testID={`source-tab-${row().source}`} label={({ tmdb: "TMDB", douban: "豆瓣", imdb: "IMDb", rt: "烂番茄" } as Record<string, string>)[row().source] || row().source} active={sourceTab() === row().source} onPress={() => openSourceTab(row().source)} color={row().status === "ok" ? COLORS.sage : COLORS.faint} />
                  )}
                </Each>
              </View>
              <If when={sourceTab() !== "main"}>
                <SourcePanel work={w} source={sourceTab()} data={sourceData()} loading={sourceLoading()} lang={props.contentLanguage === "en" ? "en" : "zh"} onPerson={props.onPerson} />
              </If>
            </View>
          ) : null}

          <View class="flex-col md:flex-row gap-8 md:gap-12 items-start">
            <View style={{ width: 330, flexShrink: 0, maxWidth: "100%", position: "relative" }}>
              <Cover work={{ ...w, cover_url: posters()[posterLang()] || w.cover_url }} ratio={0.68} rounded={22} />
              {posters().zh && posters().en ? (
                <View
                  testID="poster-language"
                  onPress={() => posterLang.set(posterLang() === "zh" ? "en" : "zh")}
                  role="button"
                  style={{ position: "absolute", right: 12, bottom: 12, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(15,14,12,0.86)", borderWidth: 1, borderColor: "#5a4a32" }}
                >
                  <Text style={{ fontSize: 9, color: COLORS.amberSoft }}>{posterLang() === "zh" ? "中文海报" : "EN Poster"}</Text>
                </View>
              ) : null}
              <View style={{ position: "absolute", left: 0, top: 0, right: 0, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 34, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundImage: "linear-gradient(to bottom, rgba(10,8,6,0.88), rgba(10,8,6,0))" }}>
                <Text style={{ fontFamily: "Songti SC", fontSize: 27, lineHeight: 33, color: "#f3ead9", fontWeight: "600", textShadow: "0 2px 12px rgba(0,0,0,0.8)" }}>{w.title}</Text>
                <Text style={{ fontSize: 9, color: "#cbbda7", letterSpacing: 1.6, paddingTop: 4 }}>{[w.year, mediaLabel(w.media_type)].filter(Boolean).join("  ·  ")}</Text>
              </View>

            </View>

            <View class="flex-1 gap-4 min-w-0 md:pl-2">
              <View class="flex-row flex-wrap items-center gap-2">
                <Eyebrow color={color}>{`${w.media_type.toUpperCase()} · ${w.douban_id ? "DOUBAN " + w.douban_id : "LOCAL ENTRY"}`}</Eyebrow>
                {w.seasons_count ? <Text style={{ fontSize: 9, color: COLORS.faint }}>{w.seasons_count} 季</Text> : null}
                {w.episodes_count ? <Text style={{ fontSize: 9, color: COLORS.faint }}>{w.episodes_count} 集</Text> : null}
                {w.runtime_minutes ? <Text style={{ fontSize: 9, color: COLORS.faint }}>{w.runtime_minutes} 分钟</Text> : null}
              </View>
              <Text style={{ fontSize: 11, color: COLORS.muted }}>{[(w.countries || []).join(" / "), mediaLabel(w.media_type)].filter(Boolean).join("  ·  ")}</Text>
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
                    <Text style={{ fontSize: 9, color: COLORS.faint, width: 68, flexShrink: 0 }}>评分</Text>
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
                  <Text style={{ fontFamily: contentLang === "en" ? "Iowan Old Style" : "Songti SC", fontSize: 13, lineHeight: 24, color: "#c3b7a5" }}>{summaryMain || "暂无简介。"}</Text>
                </View>
              </View>

            </View>
          </View>
        </View>
      </View>

      <View class="p-6 md:p-9 pt-2 gap-8">
        <EntryEditor work={w} onSave={props.onSave} onRemove={props.onRemove} canSync={props.canSync} syncDefault={props.syncDefault} showReviews={props.showReviews} />

        {episodes().length ? (
          <View class="gap-3">
            <View class="flex-row items-center justify-between">
              <Eyebrow color={COLORS.amber}>EPISODES · 分集</Eyebrow>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{episodes().length} 集 · 点击查看本集简介与演员</Text>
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
                      style={{
                        minWidth: 118,
                        flexShrink: 0,
                        borderColor: selectedEpisode()?.episode === e().episode ? COLORS.amber : "#3a3125",
                        backgroundColor: selectedEpisode()?.episode === e().episode ? "#2a2115" : "#15120e",
                      }}
                    >
                      <Text style={{ fontSize: 8, color: COLORS.faint, letterSpacing: 1 }}>EP {String(e().episode).padStart(2, "0")}</Text>
                      <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 14, color: COLORS.text }}>{e().title}</Text>
                      {e().air_date ? <Text style={{ fontSize: 8, color: COLORS.faint }}>{e().air_date}</Text> : null}
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
            {selectedEpisode() ? (
              <View class="gap-3 rounded-[16px] border border-[#2e281f] p-4" style={{ backgroundColor: "#14110d", maxWidth: 760 }}>
                <View class="flex-row flex-wrap items-center justify-between gap-2">
                  <Text style={{ fontFamily: "Songti SC", fontSize: 18, color: COLORS.text }}>第 {selectedEpisode()!.episode} 集 · {selectedEpisode()!.title}</Text>
                  {selectedEpisode()!.air_date ? <Text style={{ fontSize: 9, color: COLORS.faint }}>{selectedEpisode()!.air_date}</Text> : null}
                </View>
                <Text style={{ fontSize: 11, lineHeight: 20, color: "#b9ad9b" }}>{selectedEpisode()!.summary || "本集暂无简介。"}</Text>
                <View class="gap-2">
                  <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>本集演员</Text>
                  {selectedEpisode()!.cast && selectedEpisode()!.cast!.length ? (
                    <View class="flex-row flex-wrap gap-2">
                      <Each of={selectedEpisode()!.cast!} key={(name: string) => name}>
                        {(name) => (
                          <View onPress={() => props.onPerson(name())} role="button" class="rounded-full border border-[#3a3125] px-3 py-1.5 active:bg-[#211b14]">
                            <Text style={{ fontSize: 10, color: COLORS.amberSoft }}>{name()}</Text>
                          </View>
                        )}
                      </Each>
                    </View>
                  ) : (
                    <Text style={{ fontSize: 9, color: COLORS.faint }}>本集演员资料暂缺。</Text>
                  )}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {cast().length ? (
          <View class="gap-3">
            <View class="flex-row items-center justify-between">
              <Eyebrow color={COLORS.sage}>CAST · 演员</Eyebrow>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>点击演员查看介绍与作品</Text>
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
                      style={{ width: 84, flexShrink: 0 }}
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


        {props.series && props.series.works?.length ? (
          <View class="gap-4 border-t border-[#2c261e] pt-6">
            <View class="flex-row items-end justify-between gap-4">
              <View class="gap-1">
                <Eyebrow color={COLORS.amber}>IN CONTEXT</Eyebrow>
                <Text style={{ fontFamily: "Songti SC", fontSize: 26, color: COLORS.text }}>{props.series.title}</Text>
              </View>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{props.series.kind === "show" ? "季播剧集" : "系列作品"} · {props.series.count} 部</Text>
            </View>
            <Text style={{ fontSize: 11, lineHeight: 19, color: COLORS.muted, maxWidth: 760 }}>{props.series.overview}</Text>
            <View class="flex-row flex-wrap gap-3">
              <Each of={props.series.works} key={(it: Work) => it.id}>
                {(it, i) => (
                <View
                  onPress={() => props.onOpen(it().id)}
                  role="button"
                  class="flex-row items-center gap-3 rounded-[14px] border p-2.5 active:opacity-75"
                  style={{
                    width: 250,
                    borderColor: it().id === w.id ? COLORS.amber : COLORS.line,
                    backgroundColor: it().id === w.id ? "#241d14" : "#16130f",
                  }}
                >
                  <Text style={{ fontFamily: "Iowan Old Style", fontSize: 16, color: it().id === w.id ? COLORS.amber : COLORS.faint }}>{i() + 1}</Text>
                  <View style={{ width: 40 }}>
                    <Cover work={it()} ratio={0.68} rounded={6} />
                  </View>
                  <View class="flex-1 gap-1 min-w-0">
                    <Text class="line-clamp-1" style={{ fontSize: 11, color: COLORS.text }}>{it().title}</Text>
                    <Text style={{ fontSize: 8, color: COLORS.faint }}>{it().year || ""} · {it().entry ? statusLabel(it().media_type, it().entry!.status) : ""}</Text>
                  </View>
                </View>
                )}
              </Each>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}


function EntryEditor(props: { work: Work; onSave: (patch: any) => Promise<void>; onRemove: () => Promise<void>; canSync: boolean; syncDefault: boolean; showReviews: boolean }) {
  const status = signal(props.work.entry?.status ?? "wish");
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

  const save = async () => {
    saving.set(true);
    try {
      await props.onSave({
        status: status(),
        rating: rating() || null,
        review: review(),
        favorite: favorite(),
        sync_remote: props.canSync && syncRemote(),
      });
    } finally {
      saving.set(false);
    }
  };

  return (
    <View class="rounded-[22px] border border-[#3a3125] p-5 md:p-6 gap-5" style={{ backgroundColor: "#17140f" }}>
      <View class="flex-row flex-wrap items-center justify-between gap-4">
        <View class="gap-1">
          <Eyebrow color={COLORS.amber}>YOUR MARGIN</Eyebrow>
          <Text style={{ fontFamily: "Songti SC", fontSize: 23, color: COLORS.text }}>你的批注</Text>
        </View>
        <View class="flex-row items-center gap-2">
          <View
            onPress={() => favorite.set(!favorite())}
            role="button"
            class="rounded-full border px-3 py-1.5"
            style={{ borderColor: favorite() ? COLORS.clay : COLORS.line, backgroundColor: favorite() ? "#2a1714" : "transparent" }}
          >
            <Text style={{ fontSize: 10, color: favorite() ? COLORS.clay : COLORS.faint }}>{favorite() ? "♥ 心爱" : "♡ 标记心爱"}</Text>
          </View>
          <StatusPill status={status()} type={props.work.media_type} />
        </View>
      </View>

      <View class="flex-row flex-wrap items-center gap-2">
        {["wish", "doing", "done", "dropped"].map((s) => (
          <View
            onPress={() => status.set(s as any)}
            role="button"
            class="rounded-full border px-3 py-1.5"
            style={{
              borderColor: status() === s ? COLORS.amber : COLORS.line,
              backgroundColor: status() === s ? COLORS.amber : "transparent",
            }}
          >
            <Text style={{ fontSize: 10, color: status() === s ? "#17130e" : COLORS.muted }}>{statusLabel(props.work.media_type, s)}</Text>
          </View>
        ))}
      </View>

      <View class="flex-row flex-wrap items-center gap-5">
        <View class="gap-1">
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>你的评分</Text>
          <View class="flex-row items-center gap-2">
            <Stars value={rating()} size={22} onPick={(v) => rating.set(v)} />
            <View onPress={() => rating.set(Math.max(0, rating() - 0.5))} role="button" class="rounded-full border border-[#3d3427] px-2 py-1">
              <Text style={{ fontSize: 9, color: COLORS.muted }}>−0.5</Text>
            </View>
            <Text style={{ fontFamily: "Iowan Old Style", fontSize: 20, color: rating() ? COLORS.amber : COLORS.faint }}>
              {rating() ? rating().toFixed(1) : "—"}
            </Text>
            <View onPress={() => rating.set(Math.min(10, rating() + 0.5))} role="button" class="rounded-full border border-[#3d3427] px-2 py-1">
              <Text style={{ fontSize: 9, color: COLORS.muted }}>+0.5</Text>
            </View>
            {rating() ? (
              <View onPress={() => rating.set(0)} role="button" class="px-1.5 py-1">
                <Text style={{ fontSize: 9, color: COLORS.faint }}>清除</Text>
              </View>
            ) : null}
          </View>
        </View>
        <View class="flex-1" />
        <Text style={{ fontSize: 9, color: COLORS.faint }}>10 分制 · 星星左半 0.5 / 右半 1 分</Text>
      </View>

      <If when={props.showReviews}>
        <View class="gap-2">
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>短评 / 笔记</Text>
          <Input
            value={review()}
            onChange={({ value }) => review.set(value)}
            multiline
            placeholder="写下一句只属于你的话…"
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
          <Button label={saving() ? "保存中…" : "保存修改"} onPress={save} disabled={saving()} />
          {props.canSync ? (
            <View
              onPress={() => syncRemote.set(!syncRemote())}
              role="button"
              class="flex-row items-center gap-2 rounded-full border px-3 py-1.5"
              style={{ borderColor: syncRemote() ? COLORS.sage : COLORS.line, backgroundColor: syncRemote() ? "#1d2a24" : "transparent" }}
            >
              <Text style={{ fontSize: 9, color: syncRemote() ? COLORS.sage : COLORS.faint }}>{syncRemote() ? "✓ 同时同步到豆瓣" : "仅保存本地"}</Text>
            </View>
          ) : (
            <Text style={{ fontSize: 9, color: COLORS.faint }}>豆瓣未连接，仅保存本地</Text>
          )}
        </View>
        <View
          onPress={async () => { removing.set(true); try { await props.onRemove(); } finally { removing.set(false); } }}
          role="button"
          class="px-2 py-1"
        >
          <Text style={{ fontSize: 9, color: "#775e53" }}>{removing() ? "移除中…" : "从图书馆移除"}</Text>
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
          <Text style={{ fontFamily: "Songti SC", fontSize: 42, lineHeight: 52, color: COLORS.text, fontWeight: "600" }}>{c.title}</Text>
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
