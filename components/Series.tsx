import { Scroll, Text, View } from "nsh";
import { asset, mediaLabel } from "../lib/api";
import type { Series } from "../lib/types";
import { COLORS, Cover, Eyebrow, SectionTitle } from "./ui";

export function SeriesPage(props: { series: Series[]; onOpen: (id: number) => void }) {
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
          props.series.map((s, idx) => <SeriesRow series={s} index={idx} onOpen={props.onOpen} />)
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
      <Text class="truncate" style={{ fontSize: 9, color: "#756b5d" }}>{props.note}</Text>
    </View>
  );
}

function SeriesRow(props: { series: Series; index: number; onOpen: (id: number) => void }) {
  const s = props.series;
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
                <Text style={{ fontSize: 8, color: COLORS.amber, letterSpacing: 1 }}>{s.type_label || mediaLabel(s.media_type)}</Text>
              </View>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{s.kind === "show" ? "季播剧集" : "系列作品"}</Text>
            </View>
            <Text class="line-clamp-2" style={{ fontSize: 11, lineHeight: 19, color: COLORS.muted, maxWidth: 720 }}>{s.overview}</Text>
            <View class="flex-row items-center gap-3">
              <Text style={{ fontSize: 9, color: COLORS.sage }}>{s.count} 部</Text>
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
        {s.works.map((w, i) => (
          <View onPress={() => props.onOpen(w.id)} role="button" class="gap-2 active:opacity-75" style={{ width: 120, flexShrink: 0 }}>
            <View class="relative">
              <Cover work={w} ratio={0.68} rounded={12} />
              <View
                class="absolute left-2 top-2 h-5 w-5 items-center justify-center rounded-full"
                style={{ backgroundColor: "rgba(15,14,12,0.82)" }}
              >
                <Text style={{ fontSize: 9, color: COLORS.amber, fontWeight: "700" }}>{i + 1}</Text>
              </View>
            </View>
            <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 13, color: COLORS.text }}>{w.title}</Text>
            <Text style={{ fontSize: 8, color: COLORS.faint }}>{w.year || ""}</Text>
          </View>
        ))}
      </Scroll>
    </View>
  );
}
