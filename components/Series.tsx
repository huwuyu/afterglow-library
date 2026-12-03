import { Scroll, Text, View, effect, signal } from "nsh";
import { mediaLabel, seriesSeasons } from "../lib/api";
import type { Series } from "../lib/types";
import { ClampedText, COLORS, Cover, Eyebrow, SectionTitle } from "./ui";

export function SeriesPage(props: { series: Series[]; onOpen: (id: number) => void; onOpenSeason: (seriesId: number, seasonNumber: number) => Promise<void> }) {
  return (
    <View class="flex-1 gap-8 p-6 md:p-9">
      <SectionTitle
        index="SERIES & SEASONS · 02"
        title="故事从来不止一部。"
        description="三部曲、季播剧、同一宇宙里的不同切片。把它们按顺序放回同一条时间线上，才能看见一个更大的形状。"
      />

      <View class="grid grid-cols-2 md:grid-cols-4 gap-3">
        <MiniStat label="系列" value={String(props.series.length)} note="已编目的故事群" />
        <MiniStat label="作品" value={String(props.series.reduce((n, s) => n + (s.count ?? 0), 0))} note="被串联起来的单件" />
        <MiniStat label="已完成" value={String(props.series.reduce((n, s) => n + (s.done_count ?? 0), 0))} note="按系列计" />
        <MiniStat label="最长系列" value={String(Math.max(0, ...props.series.map((s) => s.count ?? 0)))} suffix="部" note="一次完整的远行" />
      </View>

      <View class="gap-6">
        {props.series.length ? (
          props.series.map((s, idx) => <SeriesRow series={s} index={idx} onOpen={props.onOpen} onOpenSeason={props.onOpenSeason} />)
        ) : (
          <View class="rounded-[24px] border border-dashed border-[#3b3328] px-8 py-16 items-center gap-3">
            <Text style={{ fontFamily: "Songti SC", fontSize: 24, color: COLORS.text }}>还没有系列</Text>
            <Text style={{ fontSize: 12, color: COLORS.muted }}>从豆瓣导入两季以上的剧集，系统会自动把它们归入同一系列。</Text>
          </View>
        )}
      </View>

      <View class="rounded-[22px] border border-[#2f281f] p-5 flex-row flex-wrap items-center justify-between gap-4" style={{ backgroundColor: "#16130f" }}>
        <View class="gap-1">
          <Eyebrow color={COLORS.sage}>HOW IT WORKS</Eyebrow>
          <Text style={{ fontSize: 12, color: COLORS.muted, lineHeight: 20 }}>
            电影三部曲由编目数据手动串联；剧集按「第 X 季」自动归组。打开单件作品，可以在详情页看到它在系列里的位置。
          </Text>
        </View>
        <Text style={{ fontSize: 22, color: COLORS.sage }}>↗</Text>
      </View>
    </View>
  );
}

function MiniStat(props: { label: string; value: string; suffix?: string; note: string }) {
  return (
    <View class="gap-2 rounded-[16px] border border-[#2d271f] p-4" style={{ backgroundColor: "#17140f" }}>
      <Text style={{ fontSize: 9, letterSpacing: 1.8, color: COLORS.faint }}>{props.label}</Text>
      <View class="flex-row items-baseline gap-1">
        <Text style={{ fontFamily: "Iowan Old Style", fontSize: 26, color: COLORS.text, fontWeight: "600" }}>{props.value}</Text>
        {props.suffix ? <Text style={{ fontSize: 9, color: COLORS.faint }}>{props.suffix}</Text> : null}
      </View>
    </View>
  );
}

function SeriesRow(props: { series: Series; index: number; onOpen: (id: number) => void; onOpenSeason: (seriesId: number, seasonNumber: number) => Promise<void> }) {
  const s = props.series;
  const remote = signal<any[]>([]);
  const opening = signal(0);
  effect(() => {
    const series = props.series;
    if (series.kind !== "show" || series.media_type !== "tv") {
      remote.set([]);
      return;
    }
    let live = true;
    void seriesSeasons(series.id)
      .then((res) => { if (live) remote.set(res.seasons || []); })
      .catch(() => { if (live) remote.set([]); });
    return () => { live = false; };
  });
  // 系列页展示这条时间线上的所有作品：已标记的在前，没入库的季从 TMDB 补齐。
  const cards = () => {
    const owned = s.works.map((w, i) => ({
      key: `w-${w.id}`,
      number: Number(w.season_number || w.series_order || i + 1),
      title: w.title,
      year: w.year ? String(w.year) : "",
      cover: w.cover_url || "",
      workId: w.id,
      remote: false,
    }));
    const ownedNumbers = new Set(owned.map((x) => x.number));
    const extra = remote()
      .filter((r: any) => !ownedNumbers.has(Number(r.season_number)))
      .map((r: any) => ({
        key: `r-${r.season_number}`,
        number: Number(r.season_number),
        title: r.title || `${s.title} 第${r.season_number}季`,
        year: String(r.year || ""),
        cover: r.cover_url || "",
        workId: 0,
        remote: true,
      }));
    return [...owned, ...extra].sort((a, b) => a.number - b.number);
  };
  const openSeason = async (seasonNumber: number) => {
    if (opening()) return;
    opening.set(seasonNumber);
    try {
      await props.onOpenSeason(s.id, seasonNumber);
    } finally {
      opening.set(0);
    }
  };
  return (
    <View class="gap-4 rounded-[22px] border border-[#2d271f] p-5 md:p-6" style={{ backgroundColor: "#15120e" }}>
      <View class="flex-row items-start justify-between gap-5">
        <View class="flex-row items-start gap-4 flex-1">
          <Text style={{ fontFamily: "Iowan Old Style", fontSize: 32, color: COLORS.amber, lineHeight: 36 }}>
            {String(props.index + 1).padStart(2, "0")}
          </Text>
          <View class="gap-2 flex-1">
            <View class="flex-row items-center gap-2 flex-wrap">
              <Text style={{ fontFamily: "Songti SC", fontSize: 24, color: COLORS.text, fontWeight: "600" }}>{s.title}</Text>
              <View class="rounded-full border border-[#4a3d2a] px-2 py-1">
                <Text style={{ fontSize: 9, color: COLORS.amber, letterSpacing: 1 }}>{s.type_label || mediaLabel(s.media_type)}</Text>
              </View>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{s.kind === "show" ? "季播剧集" : "系列作品"}</Text>
            </View>
            <ClampedText text={s.overview} lines={2} fontSize={11} lineHeight={19} label="系列简介" width={700} />
            <View class="flex-row items-center gap-3">
              <Text style={{ fontSize: 9, color: COLORS.sage }}>{cards().length} 部</Text>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>已完成 {s.done_count} 部</Text>
            </View>
          </View>
        </View>
      </View>

      <Scroll
        horizontal
        scrollbar={false}
        style={{ width: "100%", height: 238 }}
        contentStyle={{ flexDirection: "row", gap: 14, paddingBottom: 4 }}
      >
        {cards().map((card) => {
          const busy = opening() === card.number;
          return (
            <View
              testID={`series-${s.id}-season-${card.number}`}
              onPress={() => { if (busy) return; if (card.workId) props.onOpen(card.workId); else void openSeason(card.number); }}
              role="button"
              class="gap-2 active:opacity-75"
              style={{ cursor: "pointer", width: 120, flexShrink: 0, opacity: busy ? 0.6 : card.remote ? 0.88 : 1 }}
            >
              <View class="relative">
                <Cover work={{ media_type: s.media_type, title: card.title, cover_url: card.cover, entry: null } as any} ratio={0.68} rounded={12} />
                <View
                  class="absolute left-2 top-2 h-5 w-5 items-center justify-center rounded-full"
                  style={{ backgroundColor: "rgba(15,14,12,0.82)" }}
                >
                  <Text style={{ fontSize: 9, color: COLORS.amber, fontWeight: "700" }}>{card.number}</Text>
                </View>
                {card.remote ? (
                  <View class="absolute left-2 bottom-2 rounded-full px-2 py-0.5" style={{ backgroundColor: "rgba(15,14,12,0.82)" }}>
                    <Text style={{ fontSize: 9, color: COLORS.amber }}>{busy ? "打开中…" : "未入库"}</Text>
                  </View>
                ) : null}
              </View>
              <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 13, color: COLORS.text }}>{card.title}</Text>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{card.year || ""}</Text>
            </View>
          );
        })}
      </Scroll>
    </View>
  );
}
