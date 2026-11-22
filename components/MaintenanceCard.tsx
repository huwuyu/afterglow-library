import { Text, View, signal } from "nsh";
import { startSummaryRefresh, stopSummaryRefresh, summaryRefreshStatus, summaryStats } from "../lib/api";
import type { SummaryJob } from "../lib/types";
import { Button, COLORS, Eyebrow, ProgressBar } from "./ui";

export function MaintenanceCard(props: { sources: string[] }) {
  const job = signal<SummaryJob | null>(null);
  const stats = signal<any>(null);
  const busy = signal(false);
  const notice = signal("");
  let timer: any = null;
  let statusTimer: any = null;
  let requestSeq = 0;

  const loadStats = async () => {
    try { stats.set(await summaryStats()); } catch {}
  };
  void loadStats();

  const poll = async () => {
    const mine = ++requestSeq;
    try {
      const st = (await summaryRefreshStatus()) as SummaryJob;
      if (mine !== requestSeq) return;
      job.set(st);
      notice.set("");
      if (!st.running) {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        void loadStats();
      }
    } catch (e: any) {
      notice.set(e?.message || "读取缓存状态失败");
    }
  };

  void poll();
  statusTimer = setInterval(() => { void poll(); }, 4000);

  const start = async () => {
    if (!props.sources.length) return;
    ++requestSeq;
    busy.set(true);
    notice.set("正在启动缓存…");
    job.set({ running: true, total: 0, done: 0, updated: 0, failed: 0, message: "正在启动缓存…", started_at: null, finished_at: null });
    try {
      const st = (await startSummaryRefresh(400, false)) as SummaryJob;
      job.set(st);
      notice.set("");
      if (timer) clearInterval(timer);
      timer = setInterval(() => { void poll(); }, 1800);
    } catch (e: any) {
      notice.set(e?.message || "启动缓存失败");
    } finally {
      busy.set(false);
    }
  };

  const stop = async () => {
    ++requestSeq;
    busy.set(true);
    try {
      const st = (await stopSummaryRefresh()) as SummaryJob;
      job.set(st);
      notice.set("");
      if (timer) clearInterval(timer);
      timer = null;
      void loadStats();
    } catch (e: any) {
      notice.set(e?.message || "停止缓存失败");
    } finally {
      busy.set(false);
    }
  };

  const enabled = props.sources;
  return (
    <View class="gap-3 rounded-[18px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
      <Eyebrow color={COLORS.sage}>MAINTENANCE</Eyebrow>
      <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>资料缓存</Text>
      <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>
        按作品缓存资料：详情页未缓存时直接请求 TMDB，中文缺失再走豆瓣；这里只负责提前批量缓存，未勾选的来源不会请求。
      </Text>
      <Text style={{ fontSize: 9, lineHeight: 16, color: COLORS.faint }}>
        存储压力很小：一条简介约 200–500 字，10,000 条约 4–10 MB。演员资料按需缓存。豆瓣请求已放慢到约 1.4 秒一次，限流时会指数退避，宁可慢一点。
      </Text>

      {job() && job()!.total > 0 ? (
        <View class="gap-2">
          <ProgressBar value={job()!.total ? (job()!.done * 100) / job()!.total : 0} color={COLORS.sage} height={5} />
          <View class="flex-row flex-wrap gap-3">
            <Text style={{ fontSize: 9, color: COLORS.muted }}>
              {job()!.running ? "作品缓存" : job()!.done < job()!.total ? "已结束" : "完成"} {job()!.done}/{job()!.total}
            </Text>
            <Text style={{ fontSize: 9, color: COLORS.sage }}>简介 {job()!.summary_updated || 0}</Text>
            <Text style={{ fontSize: 9, color: COLORS.amberSoft }}>演员 {job()!.actors_updated || 0}</Text>
            {job()!.failed ? <Text style={{ fontSize: 9, color: COLORS.clay }}>失败 {job()!.failed}</Text> : null}
            {job()!.skipped ? <Text style={{ fontSize: 9, color: COLORS.faint }}>跳过 {job()!.skipped}</Text> : null}
          </View>
        </View>
      ) : null}

      {stats() ? (
        <View class="gap-2">
          <View class="gap-1.5 rounded-[10px] px-3 py-2" style={{ backgroundColor: "#11100d" }}>
            <Text style={{ fontSize: 8, color: COLORS.faint, letterSpacing: 1.4 }}>简介 / 评分</Text>
            <View class="flex-row flex-wrap gap-x-4 gap-y-1">
              {enabled.includes("tmdb") ? (
                <Text style={{ fontSize: 9, color: COLORS.sage }}>TMDB {stats().tmdb_done || 0} / 待 {stats().tmdb_pending || 0}</Text>
              ) : null}
              {enabled.includes("douban") ? (
                <Text style={{ fontSize: 9, color: COLORS.sage }}>豆瓣 {stats().zh_done || 0} / 待 {stats().zh_pending || 0}</Text>
              ) : null}
              {enabled.includes("imdb") ? (
                <Text style={{ fontSize: 9, color: COLORS.amber }}>IMDb {stats().en_done || 0} / 待 {stats().en_pending || 0}</Text>
              ) : null}
              {enabled.includes("rt") ? (
                <Text style={{ fontSize: 9, color: COLORS.clay }}>烂番茄 {stats().rt_done || 0} / 待 {stats().rt_pending || 0}</Text>
              ) : null}
              <Text style={{ fontSize: 9, color: COLORS.faint }}>共 {stats().total || 0}</Text>
            </View>
          </View>
          {enabled.includes("actors") ? (
            <View class="gap-1.5 rounded-[10px] px-3 py-2" style={{ backgroundColor: "#11100d" }}>
              <Text style={{ fontSize: 8, color: COLORS.faint, letterSpacing: 1.4 }}>演员资料</Text>
              <Text style={{ fontSize: 9, color: COLORS.amberSoft }}>已补全 {stats().actors_done || 0} / 待 {stats().actors_pending || 0}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {enabled.length ? (
        <View class="flex-row flex-wrap items-center gap-2">
          <Button
            label={job()?.running ? "缓存中…" : (job()?.done && job()!.done < job()!.total ? "继续缓存" : "批量缓存已选来源")}
            tone={job()?.running ? "quiet" : "solid"}
            small
            onPress={() => { if (!job()?.running) void start(); }}
            disabled={busy() || !!job()?.running}
          />
          <Text style={{ fontSize: 9, color: notice() ? COLORS.clay : COLORS.faint }}>{job()?.message || notice() || "尚未运行"}</Text>
        </View>
      ) : (
        <Text style={{ fontSize: 9, color: COLORS.clay }}>没有勾选缓存来源，批量缓存不会执行。</Text>
      )}

      {job()?.items?.length ? (
        <View class="gap-1.5 rounded-[10px] px-3 py-2" style={{ backgroundColor: "#11100d" }}>
          <Text style={{ fontSize: 8, color: COLORS.faint, letterSpacing: 1.4 }}>最近处理</Text>
          <Each of={job()!.items!.slice(-6)} key={(item: any, i: number) => `${i}-${item.title}`}>
            {(item) => (
              <View class="flex-row items-center gap-2">
                <Text style={{ fontSize: 9, color: item().skipped ? COLORS.faint : item().ok ? COLORS.sage : COLORS.clay }}>{item().skipped ? "·" : item().ok ? "✓" : "×"}</Text>
                <Text class="line-clamp-1" style={{ fontSize: 9, color: COLORS.muted, flex: 1 }}>{item().title}</Text>
                <Text style={{ fontSize: 8, color: COLORS.faint }}>
                  {item().skipped ? "跳过" : ([item().tmdb ? "TMDB" : "", item().summary ? "简介" : "", item().actors ? "演员" : "", item().rt ? "番茄" : ""].filter(Boolean).join(" · ") || "无变化")}
                </Text>
              </View>
            )}
          </Each>
        </View>
      ) : null}


    </View>
  );
}
