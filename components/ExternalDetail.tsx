import { Image, Scroll, Text, View, signal } from "nsh";
import { addWork, asset, mediaLabel, previewWork } from "../lib/api";
import type { SearchResult, Work } from "../lib/types";
import { Button, ClampedText, COLORS, Cover, Eyebrow, RatingLine } from "./ui";

export function ExternalDetail(props: { item: SearchResult; ratingSources: string[]; onBack: () => void; onAdded: (id: number) => void; onPerson: (name: string) => void }) {
  const work = signal<Work | null>(null);
  const loading = signal(true);
  const error = signal("");
  const adding = signal(false);

  const load = async () => {
    try {
      const res = await previewWork(props.item.media_type, props.item.douban_id || "", props.item.title, props.item.year || 0);
      work.set({ ...res.work, id: 0, entry: null } as Work);
    } catch (e: any) {
      error.set(e?.message || "无法读取作品简介");
      work.set({ ...props.item, id: 0, entry: null, genres: props.item.genres || [], summary: props.item.summary || "" } as any);
    } finally {
      loading.set(false);
    }
  };
  void load();

  const add = async (status: string) => {
    const w = work();
    if (!w) return;
    adding.set(true);
    try {
      const res = await addWork({
        media_type: w.media_type, douban_id: w.douban_id || null, imdb_id: w.imdb_id || null,
        title: w.title, year: w.year, creator: w.creator, summary: w.summary,
        cover_url: w.cover_url, genres: w.genres || [], status, enrich: true,
      });
      if (res.work?.id) props.onAdded(res.work.id);
    } catch (e: any) {
      error.set(e?.message || "加入失败");
    } finally {
      adding.set(false);
    }
  };

  return (
    <View class="flex-1">
      <View style={{ position: "relative", overflow: "hidden" }}>
        {work()?.cover_url ? (
          <Image src={asset(work()!.cover_url || "")} blurRadius={36} style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.18 }} />
        ) : null}
        <View style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", backgroundImage: "linear-gradient(to bottom, rgba(15,14,12,0.45), #0f0e0c 92%)" }} />
        <View class="p-6 md:p-9 gap-6" style={{ position: "relative" }}>
          <View class="items-start">
            <Button label="← 返回" tone="quiet" small onPress={props.onBack} />
          </View>
          {loading() ? (
            <View class="items-center justify-center py-20 gap-2">
              <Text style={{ fontSize: 11, color: COLORS.muted }}>正在拉取作品简介…</Text>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>TMDB 优先，豆瓣兜底</Text>
            </View>
          ) : work() ? (
            <View class="flex-col gap-3">
              <Text style={{ width: 330, maxWidth: "100%", fontFamily: "Songti SC", fontSize: 26, lineHeight: 34, color: COLORS.text, fontWeight: "600" }}>{work()!.title}</Text>
              <View class="flex-col md:flex-row gap-8 items-start">
                <View style={{ width: 330, flexShrink: 0, maxWidth: "100%" }}>
                  <Cover work={work()!} ratio={0.68} rounded={22} />
                </View>
                <View class="flex-1 gap-4 min-w-0">
                  <View class="grid grid-cols-1 gap-y-2 rounded-[14px] border border-[#2e281f] p-4" style={{ backgroundColor: "#14110d", maxWidth: 620 }}>
                    {[
                      ["年份", work()!.year ? String(work()!.year) : ""],
                      ["类型", mediaLabel(work()!.media_type)],
                      ["导演", work()!.creator || ""],
                      ["国家", (work()!.countries || []).join(" / ")],
                    ].filter(([, value]) => value).map(([label, value]) => (
                      <View class="flex-row gap-3" style={{ alignItems: "flex-start" }}>
                        <Text style={{ fontSize: 9, color: COLORS.faint, width: 68, flexShrink: 0, paddingTop: 2 }}>{label}</Text>
                        <Text style={{ fontSize: 10, lineHeight: 17, color: COLORS.muted, flex: 1 }}>{value}</Text>
                      </View>
                    ))}
                    <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                      <Text style={{ fontSize: 9, color: COLORS.faint, width: 68, flexShrink: 0 }}>评分</Text>
                      <RatingLine work={work()!} sources={props.ratingSources} />
                    </View>
                  </View>
                  <View class="gap-3 rounded-[16px] border border-[#2e281f] p-4" style={{ backgroundColor: "#14110d", maxWidth: 760 }}>
                    <Eyebrow color={COLORS.amber}>STORY · 简介</Eyebrow>
                    <ClampedText text={(work()!.summary_zh || work()!.summary) || "暂无简介。"} lines={5} fontSize={13} lineHeight={24} color="#c3b7a5" fontFamily="Songti SC" label="简介 · 全文" />
                  </View>
                  {(() => {
                    const meta = work()!.metadata || {};
                    const cast = (meta.actors_zh || meta.actors || []).slice(0, 8);
                    const images = meta.actor_images_zh || meta.actor_images || {};
                    return cast.length ? (
                      <View class="gap-2">
                        <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>演员</Text>
                        <View class="flex-row flex-wrap gap-3">
                          <Each of={cast} key={(name: string) => name}>
                            {(name) => (
                              <View onPress={() => props.onPerson(name())} role="button" class="items-center gap-1.5 active:opacity-70" style={{ cursor: "pointer", width: 66 }}>
                                <View class="items-center justify-center rounded-full overflow-hidden" style={{ width: 52, height: 52, backgroundColor: "#2b241a", borderWidth: 1, borderColor: "#3a3125" }}>
                                  {images[name()] ? <Image src={asset(images[name()])} style={{ width: 52, height: 52, objectFit: "cover" }} /> : <Text style={{ fontSize: 18, color: COLORS.amberSoft }}>{name().slice(0, 1)}</Text>}
                                </View>
                                <Text class="text-center line-clamp-1" style={{ fontSize: 9, color: COLORS.text, width: 66 }}>{name()}</Text>
                              </View>
                            )}
                          </Each>
                        </View>
                      </View>
                    ) : null;
                  })()}
                  {error() ? <Text style={{ fontSize: 10, color: COLORS.clay }}>{error()}</Text> : null}
                  <View class="flex-row flex-wrap gap-2 pt-1">
                    <Button label={adding() ? "加入中…" : "＋ 加入想看"} onPress={() => add("wish")} disabled={adding()} />
                    <Button label="✓ 标记看过" tone="line" onPress={() => add("done")} disabled={adding()} />
                  </View>
                  <Text style={{ fontSize: 9, color: COLORS.faint }}>加入后会进入作品详情，可继续评分、评论和同步豆瓣。</Text>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}
