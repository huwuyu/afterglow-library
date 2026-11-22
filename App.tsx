import { Scroll, Text, View, computed, mount, signal } from "nsh";
import { importDouban, removeEntry as removeEntryApi, loadRecommendations, loginDouban, logoutDouban, patchEntry, saveRecommendation, saveSettings, bootstrap as fetchBootstrap, enrichWork } from "./lib/api";
import type { Bootstrap, ImportResult, Recommendation, Series, Work } from "./lib/types";
import { MobileNav, Sidebar, TopBar } from "./components/Shell";
import { Library } from "./components/Library";
import { SeriesPage } from "./components/Series";
import { Discover } from "./components/Discover";
import { ImportPage } from "./components/ImportPage";
import { SettingsPage } from "./components/SettingsPage";
import { SearchOverlay } from "./components/SearchOverlay";
import { WorkDetail, RecommendationDetail } from "./components/Detail";
import { COLORS, BrandMark } from "./components/ui";

function App() {
  const data = signal<Bootstrap | null>(null);
  const error = signal("");
  const view = signal<any>("library");
  const selectedId = signal<number | null>(null);
  const selectedRec = signal<Recommendation | null>(null);
  const returnView = signal<any>("library");
  const searchOpen = signal(false);
  const recs = signal<Recommendation[]>([]);
  const recsLoaded = signal(false);
  const recsLoading = signal(false);
  const recSaving = signal<number | null>(null);
  const toast = signal("");
  let toastTimer: any = null;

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

  const openRec = (rec: Recommendation) => {
    selectedRec.set(rec);
    view.set("rec");
  };

  const saveEntry = async (patch: any) => {
    const w = selectedWork();
    if (!w) return;
    try {
      await patchEntry(w.id, patch);
      await refresh();
      notify("批注已保存");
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

  const acceptRec = async (rec: Recommendation, status: string) => {
    recSaving.set(rec.candidate_id);
    try {
      await saveRecommendation(rec.candidate_id, { status, rating: null, review: "" });
      recs.update((list) => list.filter((x) => x.candidate_id !== rec.candidate_id));
      await refresh();
      notify(status === "done" ? "已标记看过，加入图书馆" : "已加入想看");
      if (view() === "rec") go("discover");
    } catch (e: any) {
      notify(e?.message || "操作失败");
    } finally {
      recSaving.set(null);
    }
  };

  const doLogin = async (cookie: string, userId: string) => {
    const res = await loginDouban(cookie, userId);
    await refresh();
    return res;
  };

  const doLogout = async () => {
    await logoutDouban();
    await refresh();
  };

  const doImport = async (userId: string, types: string[]): Promise<ImportResult> => {
    const res = await importDouban(userId, types, 300);
    await refresh();
    recsLoaded.set(false);
    return res as ImportResult;
  };

  const doSaveSettings = async (patch: any) => {
    const res = await saveSettings(patch);
    await refresh();
    return res;
  };

  void refresh(true);

  return (
    <View class="flex-1 bg-[#0f0e0c] text-[#f2ebde]" style={{ position: "relative" }}>
      <If when={data()} else={<Splash error={error()} />}>
        {(model) => (
          <View class="flex-1 flex-row">
            <Sidebar view={view()} onNavigate={go} profile={model().profile} stats={model().stats} displayName={model().settings.display_name} connected={model().auth.logged_in} />
            <View class="flex-1 flex-col min-w-0">
              <TopBar view={view()} onSearch={() => searchOpen.set(true)} onImport={() => go("import")} onHome={() => go("library")} connected={model().auth.logged_in} />
              <Scroll style={{ flex: 1 }} scrollbar={false}>
                <If when={view() === "library"}>
                  <Library works={model().works} stats={model().stats} onOpen={openWork} onImport={() => go("import")} />
                </If>
                <If when={view() === "series"}>
                  <SeriesPage series={model().series} onOpen={openWork} />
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
                    onSave={acceptRec}
                    onOpen={openRec}
                    onLibrary={() => go("library")}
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
                  />
                </If>
                <If when={view() === "settings"}>
                  <SettingsPage data={model()} onSave={doSaveSettings} onRefresh={() => refresh()} />
                </If>
                <If when={view() === "detail" && !!selectedWork()}>
                  <Each of={selectedWork() ? [selectedWork() as Work] : []} key={(w: Work) => `${w.id}:${w.entry?.updated_at || ""}:${w.imdb_rating || ""}`}>
                    {(w) => (
                      <WorkDetail
                        work={w()}
                        series={selectedSeries()}
                        onBack={() => go(returnView())}
                        onSave={saveEntry}
                        onRemove={removeEntry}
                        onEnrich={enrich}
                        onOpen={openWork}
                      />
                    )}
                  </Each>
                </If>
                <If when={view() === "rec" && !!selectedRec()}>
                  <Each of={selectedRec() ? [selectedRec() as Recommendation] : []} key={(r: Recommendation) => r.candidate_id}>
                    {(r) => (
                      <RecommendationDetail
                        rec={r()}
                        profileName={model().profile.name}
                        onBack={() => go("discover")}
                        onSave={(status: string) => acceptRec(r(), status)}
                      />
                    )}
                  </Each>
                </If>
              </Scroll>
              <MobileNav view={view()} onNavigate={go} connected={model().auth.logged_in} />
            </View>
            <If when={searchOpen()}>
              <SearchOverlay
                onClose={() => searchOpen.set(false)}
                onAdded={() => { void refresh(); }}
                notify={notify}
              />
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
        <Text style={{ fontSize: 8, color: COLORS.faint, letterSpacing: 2 }}>LOCAL · PRIVATE · 0 TOKEN</Text>
      </View>
    </View>
  );
}

mount(App);
