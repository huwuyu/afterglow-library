import { Image, Scroll, Text, View, signal } from "nsh";
import { addWork, asset, previewWork } from "../lib/api";
import type { SearchResult, Work } from "../lib/types";
import { Button, COLORS, Cover, Eyebrow, RatingLine } from "./ui";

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
            <View class="flex-col md:flex-row gap-8 items-start">
              <View style={{ width: 238, flexShrink: 0 }}>
                <Cover work={work()!} ratio={0.68} rounded={18} />
              </View>
              <View class="flex-1 gap-4 min-w-0">
                <Eyebrow color={COLORS.amber}>WORK · 作品详情</Eyebrow>
                <Text style={{ fontFamily: "Songti SC", fontSize: 42, lineHeight: 52, color: COLORS.text, fontWeight: "600" }}>{work()!.title}</Text>
                {work()!.original_title ? <Text style={{ fontFamily: "Iowan Old Style", fontSize: 15, color: COLORS.faint, fontStyle: "italic" }}>{work()!.original_title}</Text> : null}
                <Text style={{ fontSize: 12, color: COLORS.muted }}>{[work()!.year, work()!.creator, (work()!.countries || []).join(" / ")].filter(Boolean).join("  ·  ")}</Text>
                <RatingLine work={work()!} sources={props.ratingSources} />
                <View class="flex-row flex-wrap gap-2">
                  <Each of={work()!.genres || []} key={(g: string) => g}>
                    {(g) => <Text style={{ fontSize: 9, color: COLORS.muted, borderWidth: 1, borderColor: COLORS.line, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 }}>{g()}</Text>}
                  </Each>
                </View>
                <View class="gap-1">
                  <Eyebrow color={COLORS.amber}>{"中文简介 · 豆瓣"}</Eyebrow>
                  <Text style={{ fontFamily: "Songti SC", fontSize: 13, lineHeight: 24, color: "#c3b7a5", maxWidth: 760 }}>
                    {(work()!.summary_zh || work()!.summary) || "暂无简介。"}
                  </Text>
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
                            <View onPress={() => props.onPerson(name())} role="button" class="items-center gap-1.5 active:opacity-70" style={{ width: 66 }}>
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
                <View class="flex-row flex-wrap gap-2 pt-2">
                  <Button label={adding() ? "加入中…" : "＋ 加入想看"} onPress={() => add("wish")} disabled={adding()} />
                  <Button label="✓ 标记看过" tone="line" onPress={() => add("done")} disabled={adding()} />
                </View>
                <Text style={{ fontSize: 9, color: COLORS.faint }}>加入后会进入作品详情，可继续评分、评论和同步豆瓣。</Text>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}
