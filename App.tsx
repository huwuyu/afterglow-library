import { Scroll, Text, View, computed, mount, signal } from "nsh";
import { Head } from "nsh/web";
import { addWork, importDouban, parseSources, refreshWork, removeEntry as removeEntryApi, loadRecommendations, loginDouban, logoutDouban, openRemoteSeason, patchEntry, saveRecommendation, saveSettings, bootstrap as fetchBootstrap, enrichWork, syncDouban as syncDoubanApi, resolveSync, startSummaryRefresh } from "./lib/api";
import type { Bootstrap, ImportResult, PersonWork, Recommendation, SearchResult, Series, SyncResult, Work } from "./lib/types";
import { MobileNav, Sidebar } from "./components/Shell";
import { Library } from "./components/Library";
import { SeriesPage } from "./components/Series";
import { Discover } from "./components/Discover";
import { ImportPage } from "./components/ImportPage";
import { SettingsPage } from "./components/SettingsPage";
import { SearchOverlay } from "./components/SearchOverlay";
import { WorkDetail, RecommendationDetail } from "./components/Detail";
import { RatingDialog } from "./components/RatingDialog";
import { PersonPage } from "./components/PersonPage";
import { ExternalDetail } from "./components/ExternalDetail";
import { COLORS, BrandMark } from "./components/ui";

function ratingOrder(settings: any): string[] {
  const selected = parseSources(settings?.rating_sources);
  const order = ["douban", "imdb", "tmdb"];
  if ((settings?.show_ratings || "1") === "0") return [];
  return order.filter((key) => selected.includes(key));
}

function App() {
  const data = signal<Bootstrap | null>(null);
  const error = signal("");
  const view = signal<any>("library");
  const selectedId = signal<number | null>(null);
  const selectedRec = signal<Recommendation | null>(null);
  const ratingRec = signal<Recommendation | null>(null);
  const personName = signal("");
  const searchItem = signal<SearchResult | null>(null);
  const externalBack = signal<any>("library");
  const syncResult = signal<SyncResult | null>(null);
  const syncing = signal(false);
  const returnView = signal<any>("library");
  const searchOpen = signal(false);
  const searchQ = signal("");
  const recs = signal<Recommendation[]>([]);
  const recsLoaded = signal(false);
  const recsLoading = signal(false);
  const recSaving = signal<number | null>(null);
  const toast = signal("");
  let toastTimer: any = null;
  let lastSyncAt = 0;

  const notify = (message: string) => {
    toast.set(message);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.set(""), 3200);
  };

  const refresh = async (initial = false) => {
    if (initial) data.set(null);
    try {
      const next = await fetchBootstrap();
      data.set(next);
      error.set("");
    } catch (e: any) {
      error.set(e?.message || "无法连接本地 API");
    }
  };

  const selectedWork = computed<Work | null>(() => {
    const d = data();
    if (!d || !selectedId()) return null;
    return d.works.find((w) => w.id === selectedId()) || null;
  });
  const selectedSeries = computed<Series | null>(() => {
    const d = data();
    const w = selectedWork();
    if (!d || !w || !w.series_id) return null;
    return d.series.find((s) => s.id === w.series_id) || null;
  });

  const loadRecs = async (refreshRecs = false) => {
    recsLoading.set(true);
    try {
      const res = await loadRecommendations(refreshRecs);
      recs.set(res.recommendations || []);
      recsLoaded.set(true);
    } catch (e: any) {
      notify(e?.message || "推荐加载失败");
    } finally {
      recsLoading.set(false);
    }
  };

  const go = (next: any) => {
    view.set(next);
    if (next === "discover" && !recsLoaded()) void loadRecs(false);
    if (next !== "detail" && next !== "rec") selectedId.set(null);
    if (next !== "rec") selectedRec.set(null);
  };

  const openWork = (id: number) => {
    if (view() !== "detail" && view() !== "rec") returnView.set(view());
    selectedId.set(id);
    selectedRec.set(null);
    view.set("detail");
  };

  // A candidate has no work row until it is saved, so opening it needs the same
  // path the search overlay uses: persist it as a browsed preview first, then open
  // the ordinary archive detail. That keeps one detail surface instead of two.
  const openRec = async (rec: Recommendation) => {
    if (recSaving()) return;
    recSaving.set(rec.candidate_id);
    try {
      const res = await saveRecommendation(rec.candidate_id, {
        status: "browsed",
        rating: null,
        review: "",
        sync_remote: false,
      });
      const workId = res?.work?.id;
      await refresh();
      if (workId) {
        openWork(workId);
        return;
      }
      notify("无法打开这件作品");
    } catch (e: any) {
      notify(e?.message || "打开失败");
    } finally {
      recSaving.set(null);
    }
  };

  const openSearchResult = async (item: SearchResult) => {
    searchOpen.set(false);
    if (item.library_id) {
      openWork(item.library_id);
      return;
    }
    // Use the same detail surface as the library. The work is kept as a
    // browsed item, so it does not pollute the library until the user marks it.
    try {
      const res = await addWork({
        media_type: item.media_type,
        douban_id: item.douban_id || null,
        imdb_id: item.imdb_id || null,
        title: item.title,
        year: item.year || null,
        creator: item.creator || "",
        summary: item.summary || "",
        cover_url: item.cover_url || "",
        genres: item.genres || [],
        status: "browsed",
        enrich: false,
        sync_remote: false,
      });
      if (res?.work?.id) {
        await refresh();
        openWork(res.work.id);
        return;
      }
    } catch {}
    selectedId.set(null);
    externalBack.set(view());
    searchItem.set(item);
    view.set("external");
  };

  const openExternalWork = async (work: PersonWork) => {
    // A filmography item outside the library still opens the same detail
    // surface. Add it to the wishlist first so rating and review are empty,
    // never fake values.
    try {
      const res = await addWork({
        media_type: work.media_type,
        douban_id: work.douban_id || null,
        imdb_id: work.imdb_id || null,
        title: work.title,
        year: work.year || null,
        creator: work.creator || "",
        summary: work.summary || "",
        cover_url: work.cover_url || "",
        genres: work.genres || [],
        status: "browsed",
        enrich: false,
        sync_remote: false,
      });
      if (res?.work?.id) {
        await refresh();
        openWork(res.work.id);
        return;
      }
    } catch (e: any) {
      notify(e?.message || "加入失败");
    }
    externalBack.set(view());
    selectedId.set(null);
    searchItem.set({ ...work, in_library: false, library_id: null } as any);
    view.set("external");
  };

  const expandSeason = async (seriesId: number, seasonNumber: number) => {
    try {
      const res = await openRemoteSeason(seriesId, seasonNumber);
      if (res?.work_id) {
        await refresh();
        openWork(res.work_id);
      }
    } catch (e: any) {
      notify(e?.message || "这一季暂时打不开");
    }
  };

  const openPerson = (name: string) => {
    if (view() !== "person") returnView.set(view());
    personName.set(name);
    view.set("person");
  };

  const saveEntry = async (patch: any) => {
    const w = selectedWork();
    if (!w) return;
    try {
      const res = await patchEntry(w.id, patch);
      await refresh();
      if (res?.sync && !res.sync.ok) {
        notify("本地已保存；豆瓣同步失败：" + (res.sync.message || "请检查登录"));
      } else if (res?.sync?.ok) {
        notify(res.sync.warning || "已保存并同步到豆瓣");
      } else {
        notify("批注已保存到本地");
      }
    } catch (e: any) {
      notify(e?.message || "保存失败");
      throw e;
    }
  };

  const removeEntry = async () => {
    const w = selectedWork();
    if (!w) return;
    try {
      await removeEntryApi(w.id);
      await refresh();
      go("library");
      notify("已从图书馆移除");
    } catch (e: any) {
      notify(e?.message || "移除失败");
    }
  };

  const refreshDetails = async (persist: boolean) => {
    const w = selectedWork();
    if (!w) return null;
    try {
      const res = await refreshWork(w.id, persist);
      if (!res?.ok) {
        notify(res?.message || "没有拿到新的资料");
        return res;
      }
      if (persist) {
        await refresh();
        notify(res.warnings?.length ? res.warnings.join("；") : "资料已刷新并固化");
      } else {
        notify("已实时拉取豆瓣简介");
      }
      return res;
    } catch (e: any) {
      notify(e?.message || "资料刷新失败");
      return null;
    }
  };

  const enrich = async () => {
    const w = selectedWork();
    if (!w) return;
    notify("正在查询 IMDb…");
    try {
      const res = await enrichWork(w.id);
      await refresh();
      notify(res.ok ? "IMDb 信息已补全" : (res.message || "未找到匹配的 IMDb 条目"));
    } catch (e: any) {
      notify(e?.message || "IMDb 查询失败");
    }
  };

  const acceptRec = async (rec: Recommendation, status: string, rating: number | null = null, review = "") => {
    recSaving.set(rec.candidate_id);
    try {
      const res = await saveRecommendation(rec.candidate_id, { status, rating, review, sync_remote: true });
      recs.update((list) => list.filter((x) => x.candidate_id !== rec.candidate_id));
      ratingRec.set(null);
      await refresh();
      if (res?.sync && !res.sync.ok) {
        notify("已加入图书馆；豆瓣同步失败：" + (res.sync.message || "请检查登录"));
      } else {
        notify(status === "done" ? "已标记看过，加入图书馆" : "已加入想看");
      }
      // A recommendation is only a candidate until it is saved, so there is no
      // library work to show. Once saved it is a real work, and the archive entry
      // is the surface people expect — same page as opening it from the library.
      const workId = res?.work?.id;
      if (workId) {
        openWork(workId);
      } else if (view() === "rec") {
        go("discover");
      }
    } catch (e: any) {
      notify(e?.message || "操作失败");
    } finally {
      recSaving.set(null);
    }
  };

  const requestRecSave = (rec: Recommendation, status: string) => {
    if (status === "done") {
      ratingRec.set(rec);
      return;
    }
    void acceptRec(rec, status);
  };

  const runSync = async () => {
    syncing.set(true);
    try {
      const res = await syncDoubanApi();
      syncResult.set(res as SyncResult);
      lastSyncAt = Date.now();
      await refresh();
      void startSummaryRefresh(400, false).catch(() => {});
      const removed = res.removed?.length ?? 0;
      notify(`同步完成：新增 ${res.added} · 采纳 ${res.pulled} · 冲突 ${res.conflicts?.length ?? 0}${removed ? ` · 豆瓣删除 ${removed}` : ""}`);
    } catch (e: any) {
      notify(e?.message || "豆瓣同步失败");
    } finally {
      syncing.set(false);
    }
  };

  const resolveOne = async (workId: number, choice: string) => {
    try {
      const res = await resolveSync(workId, choice);
      if (!res.ok) {
        notify(res.message || "冲突处理失败");
        return res;
      }
      syncResult.update((r) => r ? {
        ...r,
        conflicts: r.conflicts.filter((c) => c.work_id !== workId),
        removed: (r.removed || []).filter((x) => x.work_id !== workId),
      } : r);
      await refresh();
      notify(res.message || "冲突已处理");
      return res;
    } catch (e: any) {
      notify(e?.message || "冲突处理失败");
      throw e;
    }
  };

  const doLogin = async (cookie: string, userId: string) => {
    const res = await loginDouban(cookie, userId);
    await refresh();
    await runSync();
    return res;
  };

  const doLogout = async () => {
    await logoutDouban();
    syncResult.set(null);
    await refresh();
  };

  const doImport = async (userId: string, types: string[]): Promise<ImportResult> => {
    const res = await importDouban(userId, types, 300);
    await refresh();
    recsLoaded.set(false);
    void startSummaryRefresh(400, false).catch(() => {});
    return res as ImportResult;
  };

  const setPosterScale = async (scale: string) => {
    try {
      await saveSettings({ poster_scale: scale });
      await refresh();
    } catch (e: any) {
      notify(e?.message || "海报设置保存失败");
    }
  };
  const setPersonPosterScale = async (scale: string) => {
    try {
      await saveSettings({ person_poster_scale: scale });
      await refresh();
    } catch (e: any) {
      notify(e?.message || "演员页海报设置保存失败");
    }
  };

  const doSaveSettings = async (patch: any) => {
    const res = await saveSettings(patch);
    await refresh();
    return res;
  };

  void refresh(true);

  return (
    <View class="flex-1 bg-[#0f0e0c] text-[#f2ebde]" style={{ position: "relative" }}>
      <Head
        title="拾光 Afterglow"
        description="本地优先的电影、剧集与图书私人档案。"
        lang="zh-CN"
        meta={[
          { name: "theme-color", content: "#12100d" },
          { name: "apple-mobile-web-app-capable", content: "yes" },
          { name: "apple-mobile-web-app-title", content: "拾光" },
        ]}
      />
      <If when={data()} else={<Splash error={error()} />}>
        {(model) => (
          <View class="flex-1 flex-row">
            <Sidebar view={view()} onNavigate={go} onSearch={() => searchOpen.set(true)} profile={model().profile} stats={model().stats} displayName={model().settings.display_name} />
            <View class="flex-1 flex-col min-w-0">
              <Scroll style={{ flex: 1 }} scrollbar={false}>
                <If when={view() === "library"}>
                  <Library works={model().works} stats={model().stats} posterScale={model().settings.poster_scale || "standard"} ratingSources={ratingOrder(model().settings)} hoverDelay={Math.max(0.2, Number(model().settings.hover_delay || "1")) * 1000} onPosterScale={setPosterScale} onOpen={openWork} onImport={() => go("settings")} />
                </If>
                <If when={view() === "series"}>
                  <SeriesPage series={model().series} onOpen={openWork} onOpenSeason={expandSeason} />
                </If>
                <If when={view() === "discover"}>
                  <Each of={[model().profile]} key={(p: any) => `${p.updated_at}:${p.stats.total}:${p.stats.rated}`}>
                    {(profile) => (
                  <Discover
                    profile={profile()}
                    recs={recs()}
                    loading={recsLoading()}
                    savingId={recSaving()}
                    onRefresh={() => loadRecs(true)}
                    onSave={requestRecSave}
                    onOpen={openRec}
                    onLibrary={() => go("library")}
                    ratingSources={ratingOrder(model().settings)}
                    hoverDelay={Math.max(0.2, Number(model().settings.hover_delay || "1")) * 1000}
                  />
                    )}
                  </Each>
                </If>
                <If when={view() === "import"}>
                  <ImportPage
                    auth={model().auth}
                    settings={model().settings}
                    lightpanda={model().capabilities.lightpanda}
                    onLogin={doLogin}
                    onLogout={doLogout}
                    onImport={doImport}
                    syncing={syncing()}
                    syncResult={syncResult()}
                    onSync={runSync}
                    onResolve={resolveOne}
                  />
                </If>
                <If when={view() === "settings"}>
                  <SettingsPage data={model()} onSave={doSaveSettings} onRefresh={() => refresh()} onOpenDouban={() => go("import")} onSync={runSync} syncing={syncing()} syncResult={syncResult()} />
                </If>
                <If when={view() === "detail" && !!selectedWork()}>
                  <Each of={selectedWork() ? [selectedWork() as Work] : []} key={(w: Work) => `${w.id}:${w.entry?.updated_at || ""}:${w.imdb_rating || ""}:${w.updated_at || ""}`}>
                    {(w) => (
                      <WorkDetail
                        work={w()}
                        series={selectedSeries()}
                        onBack={() => go(returnView())}
                        onSave={saveEntry}
                        onRemove={removeEntry}
                        onEnrich={enrich}
                        onRefreshDetails={refreshDetails}
                        onOpen={openWork}
                        onOpenSeason={expandSeason}
                        onPerson={openPerson}
                        canSync={model().auth.logged_in && !!w().douban_id}
                        doubanConnected={model().auth.logged_in}
                        syncDefault={(model().settings.sync_douban || "1") !== "0"}
                        showReviews={(model().settings.show_reviews || "1") !== "0"}
                       
                        ratingSources={ratingOrder(model().settings)}
                        persistSources={parseSources(model().settings.persist_sources)}
                      />
                    )}
                  </Each>
                </If>
                <If when={view() === "person"}>
                  <PersonPage name={personName()} posterScale={model().settings.person_poster_scale || "compact"} ratingSources={ratingOrder(model().settings)} onPosterScale={setPersonPosterScale} onBack={() => go(returnView())} onOpenWork={openWork} onOpenExternal={openExternalWork} />
                </If>
                <If when={view() === "external" && !!searchItem()}>
                  <ExternalDetail
                    item={searchItem()!}
                    ratingSources={ratingOrder(model().settings)}
                   
                    onBack={() => go(externalBack())}
                    onAdded={(id: number) => {
                      const back = externalBack();
                      searchItem.set(null);
                      void refresh();
                      returnView.set(back);
                      selectedId.set(id);
                      view.set("detail");
                    }}
                    onPerson={openPerson}
                  />
                </If>
                <If when={view() === "rec" && !!selectedRec()}>
                  <Each of={selectedRec() ? [selectedRec() as Recommendation] : []} key={(r: Recommendation) => r.candidate_id}>
                    {(r) => (
                      <RecommendationDetail
                        rec={r()}
                        profileName={model().profile.name}
                        onBack={() => go("discover")}
                        onSave={(status: string) => requestRecSave(r(), status)}
                      />
                    )}
                  </Each>
                </If>
              </Scroll>
              <MobileNav view={view()} onNavigate={go} onSearch={() => searchOpen.set(true)} />
            </View>
            <If when={searchOpen()}>
              <SearchOverlay
                query={searchQ()}
                onQueryChange={searchQ.set}
                onClose={() => searchOpen.set(false)}
                onAdded={() => { void refresh(); }}
                onOpenResult={openSearchResult}
                notify={notify}
              />
            </If>
            <If when={ratingRec()}>
              <Each of={ratingRec() ? [ratingRec() as Recommendation] : []} key={(r: Recommendation) => r.candidate_id}>
                {(r) => (
                  <RatingDialog
                    rec={r()}
                    saving={recSaving() === r().candidate_id}
                    onSkip={() => { void acceptRec(r(), "done"); }}
                    onSave={(rating: number | null, review: string) => { void acceptRec(r(), "done", rating, review); }}
                    onClose={() => ratingRec.set(null)}
                  />
                )}
              </Each>
            </If>
            <If when={toast()}>
              <View
                style={{
                  position: "absolute",
                  bottom: 26,
                  left: 0,
                  right: 0,
                  alignItems: "center",
                  zIndex: 80,
                }}
              >
                <View class="rounded-full border border-[#5a4a32] px-4 py-2.5" style={{ backgroundColor: "#211b12" }}>
                  <Text style={{ fontSize: 11, color: COLORS.text }}>{toast()}</Text>
                </View>
              </View>
            </If>
          </View>
        )}
      </If>
    </View>
  );
}

function Splash(props: { error: string }) {
  return (
    <View class="flex-1 items-center justify-center gap-6" style={{ backgroundColor: COLORS.bg }}>
      <BrandMark size={40} />
      <View class="items-center gap-2">
        <Text style={{ fontFamily: "Songti SC", fontSize: 26, color: COLORS.text }}>
          {props.error ? "暗房的门还没打开" : "正在唤醒你的暗房…"}
        </Text>
        <Text style={{ fontSize: 11, color: COLORS.muted }}>
          {props.error || "读取本地 SQLite 与封面缓存"}
        </Text>
      </View>
      {props.error ? (
        <View class="gap-2 rounded-[16px] border border-[#4a3b2a] p-4" style={{ backgroundColor: "#17140f", maxWidth: 560 }}>
          <Text style={{ fontSize: 10, color: COLORS.clay }}>{props.error}</Text>
          <Text style={{ fontSize: 10, color: COLORS.muted, lineHeight: 18 }}>
            请确认本地 API 已启动：{"\n"}
            cd afterglow && .venv/bin/uvicorn server.app:app --port 8001
          </Text>
        </View>
      ) : null}
      <View class="flex-row items-center gap-2">
        <View style={{ width: 5, height: 5, borderRadius: 5, backgroundColor: COLORS.amber }} />
        <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 2 }}>LOCAL · PRIVATE · 0 TOKEN</Text>
      </View>
    </View>
  );
}

mount(App);
