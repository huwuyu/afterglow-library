import { Text, View, signal } from "nsh";
import { startSummaryRefresh, stopSummaryRefresh, summaryRefreshStatus, summaryStats } from "../lib/api";
import type { SummaryJob } from "../lib/types";
import { Button, COLORS, Eyebrow, ProgressBar } from "./ui";

export function MaintenanceCard() {
  const job = signal<SummaryJob | null>(null);
  const stats = signal<any>(null);
  const busy = signal(false);
  let timer: any = null;

  const loadStats = async () => {
    try { stats.set(await summaryStats()); } catch {}
  };
  void loadStats();

  const poll = async () => {
    try {
      const st = (await summaryRefreshStatus()) as SummaryJob;
      job.set(st);
      if (!st.running && timer) {
        clearInterval(timer);
        timer = null;
        void loadStats();
  void poll();
      }
    } catch {}
  };

  void poll();

  const start = async () => {
    busy.set(true);
    try {
      const st = (await startSummaryRefresh(400, false)) as SummaryJob;
      job.set(st);
      if (timer) clearInterval(timer);
      timer = setInterval(() => { void poll(); }, 1800);
    } finally {
      busy.set(false);
    }
  };

  const stop = async () => {
    busy.set(true);
    try {
      const st = (await stopSummaryRefresh()) as SummaryJob;
      job.set(st);
      if (timer) clearInterval(timer);
      timer = null;
      void loadStats();
  void poll();
    } finally {
      busy.set(false);
    }
  };

  const j = job();
  return (
    <View class="gap-3 rounded-[18px] border border-[#2e281f] p-5" style={{ backgroundColor: "#16130f" }}>
      <Eyebrow color={COLORS.sage}>MAINTENANCE</Eyebrow>
      <Text style={{ fontFamily: "Songti SC", fontSize: 20, color: COLORS.text }}>简介与演员资料</Text>
      <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>
        简介优先拉豆瓣；豆瓣没有时才用 IMDb 英文简介兜底。批量固化会把简介、演员名单写进本地 SQLite，之后离线也能看。
      </Text>
      <Text style={{ fontSize: 9, lineHeight: 16, color: COLORS.faint }}>
        存储压力很小：一条简介约 200–500 字，232 条约 100 KB；即使 10,000 条也约 4 MB。演员资料按需缓存，不预先拉全量。
      </Text>
      {stats() ? (
        <View class="flex-row flex-wrap gap-3 rounded-[10px] px-3 py-2" style={{ backgroundColor: "#11100d" }}>
          <Text style={{ fontSize: 9, color: COLORS.sage }}>已固化 {stats().solidified}</Text>
          <Text style={{ fontSize: 9, color: COLORS.clay }}>待固化 {stats().pending}</Text>
          <Text style={{ fontSize: 9, color: COLORS.faint }}>豆瓣 {stats().douban} · IMDb {stats().imdb}</Text>
          <Text style={{ fontSize: 9, color: COLORS.faint }}>共 {stats().total}</Text>
        </View>
      ) : null}
      <View class="flex-row flex-wrap items-center gap-2">
        <Button
          label={j?.running ? "停止固化" : "批量固化豆瓣简介"}
          tone={j?.running ? "line" : "solid"}
          small
          onPress={j?.running ? stop : start}
          disabled={busy()}
        />
        <Text style={{ fontSize: 9, color: COLORS.faint }}>{j?.message || "尚未运行"}</Text>
      </View>
      {j && j.total > 0 ? (
        <View class="gap-2">
          <ProgressBar value={j.total ? (j.done * 100) / j.total : 0} color={COLORS.sage} height={5} />
          <View class="flex-row flex-wrap gap-3">
            <Text style={{ fontSize: 9, color: COLORS.muted }}>进度 {j.done}/{j.total}</Text>
            <Text style={{ fontSize: 9, color: COLORS.sage }}>更新 {j.updated}</Text>
            <Text style={{ fontSize: 9, color: COLORS.clay }}>失败 {j.failed}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
