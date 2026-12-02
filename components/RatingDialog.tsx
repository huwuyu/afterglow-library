import { Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import type { Recommendation } from "../lib/types";
import { Button, COLORS, Cover, Eyebrow, Stars } from "./ui";

export function RatingDialog(props: {
  rec: Recommendation;
  saving: boolean;
  onSkip: () => void;
  onSave: (rating: number | null, review: string) => void;
  onClose: () => void;
}) {
  const rating = signal(0);
  const review = signal("");
  const w = props.rec.work;
  return (
    <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 90 }}>
      <View onPress={props.onClose} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,7,5,0.82)" }} />
      <View class="items-center" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, paddingTop: 110, paddingHorizontal: 18 }}>
        <View class="w-full gap-5 rounded-[24px] border border-[#5b4a32] p-6" style={{ maxWidth: 600, backgroundColor: "#18140f", boxShadow: "0 30px 90px rgba(0,0,0,0.65)" }}>
          <View class="flex-row items-start justify-between gap-4">
            <View class="gap-1">
              <Eyebrow color={COLORS.amber}>FINISH & REMEMBER</Eyebrow>
              <Text style={{ fontFamily: "Songti SC", fontSize: 26, color: COLORS.text }}>看完了，给它留句话？</Text>
              <Text style={{ fontSize: 10, color: COLORS.muted }}>可以现在评分写短评，也可以直接跳过；之后在详情页仍可修改。</Text>
            </View>
            <View onPress={props.onClose} role="button" class="rounded-full border border-[#3d3427] px-3 py-1.5" style={{ cursor: "pointer" }}>
              <Text style={{ fontSize: 10, color: COLORS.muted }}>关闭</Text>
            </View>
          </View>

          <View class="flex-row items-center gap-4 rounded-[16px] p-3" style={{ backgroundColor: "#12100d" }}>
            <View style={{ width: 62, flexShrink: 0 }}>
              <Cover work={{ ...w, entry: null } as any} ratio={0.68} rounded={8} />
            </View>
            <View class="flex-1 gap-1 min-w-0">
              <Text class="line-clamp-2" style={{ fontFamily: "Songti SC", fontSize: 18, color: COLORS.text }}>{w.title}</Text>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{[w.year, w.creator].filter(Boolean).join(" · ")}</Text>
              {w.douban_rating ? <Text style={{ fontSize: 9, color: COLORS.sage }}>豆瓣 {w.douban_rating!.toFixed(1)}</Text> : null}
            </View>
          </View>

          <View class="gap-2">
            <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>你的评分（10 分制，左半星 0.5 / 右半星 1 分，可跳过）</Text>
            <View class="flex-row items-center gap-2">
              <Stars value={rating()} size={22} onPick={(v) => rating.set(v)} />
              <View onPress={() => rating.set(Math.max(0, rating() - 0.5))} role="button" class="rounded-full border border-[#3d3427] px-2 py-1" style={{ cursor: "pointer" }}>
                <Text style={{ fontSize: 9, color: COLORS.muted }}>−0.5</Text>
              </View>
              <Text style={{ fontFamily: "Iowan Old Style", fontSize: 22, color: rating() ? COLORS.amber : COLORS.faint }}>{rating() ? rating().toFixed(1) : "—"}</Text>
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

          <View class="gap-2">
            <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>短评 / 笔记（可跳过）</Text>
            <Input
              value={review()}
              onChange={({ value }) => review.set(value)}
              multiline
              placeholder="看完之后，最先想留下的一句话…"
              style={{ minHeight: 80, borderWidth: 1, borderColor: COLORS.line, borderRadius: 13, padding: 12, color: COLORS.text, fontSize: 12, lineHeight: 20, backgroundColor: "#11100d" }}
            />
          </View>

          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View onPress={props.onSkip} role="button" class="px-2 py-1" style={{ cursor: "pointer" }}>
              <Text style={{ fontSize: 10, color: COLORS.faint }}>跳过，直接标记已看</Text>
            </View>
            <View class="flex-row items-center gap-2">
              <Button label={props.saving ? "保存中…" : "保存并加入"} onPress={() => props.onSave(rating() || null, review())} disabled={props.saving} />
            </View>
          </View>
          <Text style={{ fontSize: 9, color: COLORS.faint, lineHeight: 16 }}>
            登录豆瓣时，评分与 350 字以内的短评会一并同步；更长的笔记完整保存在本地。
          </Text>
        </View>
      </View>
    </View>
  );
}
