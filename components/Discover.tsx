import { Text, View } from "nsh";
import type { Persona, Recommendation } from "../lib/types";
import { asset, mediaLabel } from "../lib/api";
import { Button, COLORS, Cover, Eyebrow, HoverSummary, ProgressBar, RatingLine, SectionTitle } from "./ui";

export function Discover(props: {
  profile: Persona;
  recs: Recommendation[];
  loading: boolean;
  savingId: number | null;
  onRefresh: () => void;
  onSave: (rec: Recommendation, status: string) => void;
  onOpen: (rec: Recommendation) => void;
  onLibrary: () => void;
  ratingSources: string[];
}) {
  const p = props.profile;
  return (
    <View class="flex-1 gap-8 p-6 md:p-9">
      <View class="flex-row items-start justify-between gap-6">
        <SectionTitle
          index="TASTE PORTRAIT · 03"
          title="你不是一份口味清单。"
          description="从你的已完成、评分和评论里，读出一些你自己也未必说清楚的偏好。然后，只推荐此刻可能真正击中你的东西。"
        />
        <Button label="换一批 →" tone="line" small onPress={props.onRefresh} disabled={props.loading} />
      </View>

      <View class="flex-col xl:flex-row gap-6 items-stretch">
        <View class="w-full xl:w-[370px] gap-5 rounded-[24px] border border-[#3a3125] p-6 h-full" style={{ backgroundColor: "#17130e" }}>
          <View class="flex-row items-center justify-between">
            <Eyebrow color={COLORS.amber}>YOUR ARCHETYPE</Eyebrow>
            <Text style={{ fontSize: 9, color: COLORS.faint }}>{p.code}</Text>
          </View>
          <View class="gap-1">
            <Text style={{ fontFamily: "Iowan Old Style", fontSize: 58, lineHeight: 66, color: COLORS.amber, letterSpacing: 4 }}>{p.code || "----"}</Text>
            <Text style={{ fontFamily: "Songti SC", fontSize: 28, color: COLORS.text, fontWeight: "600" }}>{p.name}</Text>
            <Text style={{ fontSize: 10, color: COLORS.muted, letterSpacing: 0.6 }}>{p.epithet || "尚在显影"}</Text>
          </View>
          <Text style={{ fontSize: 11, lineHeight: 20, color: "#b7ab99" }}>{p.meaning}</Text>
          <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>{p.summary}</Text>
          <Button label={props.loading ? "计算中…" : "重新计算人格"} tone="line" small onPress={props.onRefresh} disabled={props.loading} />
          <View style={{ height: 1, backgroundColor: COLORS.line }} />
          <View class="gap-4">
            <Each of={p.axes} key={(axis: any) => axis.key}>
              {(axis) => (
                <View class="gap-2">
                  <View class="flex-row items-center justify-between">
                    <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 0.6 }}>{axis().left}</Text>
                    <Text style={{ fontSize: 10, color: COLORS.text, fontWeight: "600" }}>{axis().label} {axis().value}</Text>
                    <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 0.6 }}>{axis().right}</Text>
                  </View>
                  <ProgressBar value={axis().value} color={axis().key === "emotion" ? COLORS.clay : axis().key === "real" ? COLORS.sage : axis().key === "form" ? COLORS.plum : COLORS.amber} height={5} />
                </View>
              )}
            </Each>
          </View>
          <View class="flex-row flex-wrap gap-2">
            <Each of={p.keywords} key={(k: string) => k}>
              {(k) => (
                <View class="rounded-full border border-[#4b3e2c] px-2.5 py-1">
                  <Text style={{ fontSize: 9, color: COLORS.amberSoft }}>{k()}</Text>
                </View>
              )}
            </Each>
          </View>
          <View class="gap-2 rounded-[14px] p-3" style={{ backgroundColor: "#1f1a13" }}>
            <Text style={{ fontSize: 9, letterSpacing: 1.4, color: COLORS.faint }}>READING NOTES</Text>
            <Each of={p.evidence} key={(e: string) => e}>
              {(e) => <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>· {e()}</Text>}
            </Each>
          </View>
          <View class="flex-1" />
          <Button label="继续完善我的收藏" tone="ghost" small onPress={props.onLibrary} />
        </View>

        <View class="flex-1 gap-5 min-w-0 h-full">
          <View class="flex-row items-end justify-between gap-4">
            <View class="gap-1">
              <Eyebrow color={COLORS.sage}>CURATED FOR YOU</Eyebrow>
              <Text style={{ fontFamily: "Songti SC", fontSize: 24, color: COLORS.text }}>为你策展的 {props.recs.length} 件</Text>
            </View>
            <Text style={{ fontSize: 9, color: COLORS.faint, maxWidth: 260, textAlign: "right" }}>
              本地算法 · 不使用你的数据训练模型 · 每次换一批会重新计算
            </Text>
          </View>

          {props.loading ? (
            <View class="items-center justify-center gap-3 rounded-[22px] border border-dashed border-[#3b3328] py-20">
              <Text style={{ fontSize: 11, color: COLORS.muted }}>正在从你的收藏里推算下一批…</Text>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>本地计算，通常不到 1 秒</Text>
            </View>
          ) : props.recs.length ? (
            <View class="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Each of={props.recs} key={(rec: Recommendation) => rec.candidate_id}>
                {(rec) => (
                <View
                  class="gap-3 rounded-[18px] border border-[#30291f] p-4"
                  style={{ backgroundColor: "#17140f" }}
                >
                  <View class="flex-row items-start gap-4">
                    <View style={{ width: 76, flexShrink: 0 }}>
                      <HoverSummary testID={`hover-rec-${rec().work.douban_id || rec().work.title}`} summary={rec().work.summary}>
                        <Cover work={{ ...rec().work, entry: null } as any} ratio={0.7} rounded={10} />
                      </HoverSummary>
                    </View>
                    <View class="gap-1.5 flex-1 min-w-0">
                      <View class="flex-row items-center justify-between gap-2">
                        <Text style={{ fontSize: 8, color: COLORS.sage, letterSpacing: 1 }}>{mediaLabel(rec().work.media_type)}</Text>
                        <Text style={{ fontSize: 10, color: COLORS.amber, fontWeight: "700" }}>{Math.round(rec().score)}% 匹配</Text>
                      </View>
                      <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 19, color: COLORS.text, fontWeight: "600" }}>{rec().work.title}</Text>
                      <Text style={{ fontSize: 9, color: COLORS.faint }}>{[rec().work.year, rec().work.creator].filter(Boolean).join(" · ")}</Text>
                      <View class="flex-row items-center gap-2">
                        <RatingLine work={{ ...rec().work, entry: null } as any} compact sources={props.ratingSources} />
                      </View>
                    </View>
                  </View>
                  <Text class="line-clamp-3" style={{ fontSize: 10, lineHeight: 18, color: "#a79b8a" }}>{rec().reason}</Text>
                  <View class="flex-row items-center gap-2">
                    <View
                      onPress={() => props.onSave(rec(), "wish")}
                      role="button"
                      class="rounded-full border border-[#4a3d2a] px-3 py-1.5 active:bg-[#2a2115]"
                    >
                      <Text style={{ fontSize: 9, color: COLORS.amber }}>＋ 想看</Text>
                    </View>
                    <View
                      onPress={() => props.onSave(rec(), "done")}
                      role="button"
                      class="rounded-full border border-[#3d4a41] px-3 py-1.5 active:bg-[#1d2a24]"
                    >
                      <Text style={{ fontSize: 9, color: COLORS.sage }}>✓ 看过</Text>
                    </View>
                    <View class="flex-1" />
                    <View onPress={() => props.onOpen(rec())} role="button" class="px-2 py-1">
                      <Text style={{ fontSize: 9, color: COLORS.muted }}>档案 →</Text>
                    </View>
                  </View>
                </View>
                )}
              </Each>
            </View>
          ) : (
            <View class="items-center justify-center gap-3 rounded-[22px] border border-dashed border-[#3b3328] py-20">
              <Text style={{ fontFamily: "Songti SC", fontSize: 22, color: COLORS.text }}>这一批还没有合适的候选</Text>
              <Text style={{ fontSize: 11, color: COLORS.muted }}>先在图书馆里多放几件作品，或者换一批。</Text>
              <Button label="换一批" small tone="line" onPress={props.onRefresh} />
            </View>
          )}

          <View class="rounded-[20px] border border-[#2e281f] p-5 flex-row flex-wrap items-center justify-between gap-4" style={{ backgroundColor: "#16130f" }}>
            <View class="gap-1">
              <Eyebrow>THE METHOD</Eyebrow>
              <Text style={{ fontSize: 11, color: COLORS.muted, lineHeight: 19, maxWidth: 640 }}>
                推荐分数 = 类型 / 标签 / 国别 / 创作者 / 年代的相似度 × 0.72 + 豆瓣与 IMDb 口碑 × 0.22 + 媒介新鲜度 × 0.06。
                它不懂你，但它诚实。{p.shadow ? ` ${p.shadow}` : ""}
              </Text>
            </View>
            <Text style={{ fontSize: 9, color: COLORS.faint }}>0 TOKEN · LOCAL ONLY</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
