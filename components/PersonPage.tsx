import { Image, Scroll, Text, View, computed, signal } from "nsh";
import { addWork, asset, previewWork, resolvePerson } from "../lib/api";
import type { Person, PersonWork, Work } from "../lib/types";
import { Button, Chip, COLORS, Cover, Eyebrow, RatingLine } from "./ui";

const DECADES = [
  { key: "all", label: "全部年代" },
  { key: "2020", label: "2020s" },
  { key: "2010", label: "2010s" },
  { key: "2000", label: "2000s" },
  { key: "1990", label: "1990s" },
  { key: "1980", label: "1980s" },
  { key: "older", label: "更早" },
];

export function PersonPage(props: {
  name: string;
  posterScale: string;
  ratingSources: string[];
  onPosterScale: (v: string) => void;
  onBack: () => void;
  onOpenWork: (id: number) => void;
}) {
  const person = signal<Person | null>(null);
  const loading = signal(true);
  const error = signal("");
  const preview = signal<Work | null>(null);
  const adding = signal(false);
  const typeFilter = signal("all");
  const decadeFilter = signal("all");
  const filteredWorks = computed(() => {
    const t = typeFilter();
    const d = decadeFilter();
    return (person()?.works || []).filter((w) => {
      if (t !== "all" && w.media_type !== t) return false;
      if (d !== "all") {
        const y = Number(w.year || 0);
        if (d === "older" ? !(y > 0 && y < 1980) : Math.floor(y / 10) * 10 !== Number(d)) return false;
      }
      return true;
    });
  });
  const matchFilter = (t: string, d: string) => (person()?.works || []).some((w) => {
    if (t !== "all" && w.media_type !== t) return false;
    if (d === "all") return true;
    const y = Number(w.year || 0);
    return d === "older" ? y > 0 && y < 1980 : Math.floor(y / 10) * 10 === Number(d);
  });
  const chooseType = (t: string) => {
    typeFilter.set(t);
    if (decadeFilter() !== "all" && !matchFilter(t, decadeFilter())) decadeFilter.set("all");
  };
  const chooseDecade = (d: string) => {
    decadeFilter.set(d);
    if (typeFilter() !== "all" && !matchFilter(typeFilter(), d)) typeFilter.set("all");
  };
  const typeCount = (t: string) => (person()?.works || []).filter((w) => t === "all" || w.media_type === t).length;
  const decadeCount = (d: string) => (person()?.works || []).filter((w) => {
    const y = Number(w.year || 0);
    return d === "all" || (d === "older" ? y > 0 && y < 1980 : Math.floor(y / 10) * 10 === Number(d));
  }).length;

  const load = async () => {
    loading.set(true);
    error.set("");
    try {
      const res = await resolvePerson(props.name);
      person.set(res.person);
    } catch (e: any) {
      error.set(e?.message || "没有找到演员资料");
    } finally {
      loading.set(false);
    }
  };
  void load();

  const openWork = async (w: PersonWork) => {
    if (w.work_id) {
      props.onOpenWork(w.work_id);
      return;
    }
    try {
      const res = await previewWork(w.media_type, w.douban_id || "", w.title, w.year || 0);
      preview.set(res.work);
    } catch (e: any) {
      error.set(e?.message || "无法打开作品");
    }
  };

  const add = async () => {
    const w = preview();
    if (!w) return;
    adding.set(true);
    try {
      const res = await addWork({
        media_type: w.media_type, douban_id: w.douban_id || null, imdb_id: w.imdb_id || null,
        title: w.title, year: w.year, creator: w.creator, summary: w.summary,
        cover_url: w.cover_url, genres: w.genres || [], status: "wish", enrich: true,
      });
      preview.set(null);
      if (res.work?.id) props.onOpenWork(res.work.id);
    } catch (e: any) {
      error.set(e?.message || "加入失败");
    } finally {
      adding.set(false);
    }
  };

  return (
    <View class="flex-1 gap-6 p-6 md:p-9">
      <View class="items-start">
        <Button label="← 返回" tone="quiet" small onPress={props.onBack} />
      </View>
      {loading() ? (
        <View class="items-center justify-center gap-2 py-24">
          <Text style={{ fontSize: 11, color: COLORS.muted }}>正在解析演员资料…</Text>
          <Text style={{ fontSize: 9, color: COLORS.faint }}>豆瓣人物 + 作品</Text>
        </View>
      ) : person() ? (
        <View class="gap-7">
          <View class="flex-col md:flex-row gap-6 items-start">
            <View style={{ width: 170, flexShrink: 0 }}>
              {person()!.image_url ? (
                <Image src={asset(person()!.image_url || "")} style={{ width: 170, height: 220, borderRadius: 16, objectFit: "cover", backgroundColor: "#211c15" }} />
              ) : (
                <View class="items-center justify-center rounded-[16px]" style={{ width: 170, height: 220, backgroundColor: "#211c15" }}>
                  <Text style={{ fontFamily: "Songti SC", fontSize: 62, color: COLORS.amberSoft }}>{person()!.name.slice(0, 1)}</Text>
                </View>
              )}
            </View>
            <View class="flex-1 gap-3 min-w-0">
              <Eyebrow color={COLORS.amber}>PERSON · 豆瓣人物</Eyebrow>
              <Text style={{ fontFamily: "Songti SC", fontSize: 42, lineHeight: 52, color: COLORS.text, fontWeight: "600" }}>{person()!.name}</Text>
              <View class="flex-row flex-wrap gap-3">
                {person()!.imdb_id ? <Text style={{ fontSize: 9, color: COLORS.faint }}>{person()!.imdb_id}</Text> : null}
                <Text style={{ fontSize: 9, color: COLORS.faint }}>DOUBAN {person()!.douban_id || ""}</Text>
              </View>
              <Text style={{ fontSize: 12, lineHeight: 22, color: "#c3b7a5", maxWidth: 760 }}>
                {person()!.bio || "豆瓣暂无这位演员的详细简介。"}
              </Text>
            </View>
          </View>

          <View class="gap-4 border-t border-[#2c261e] pt-6">
            <View class="flex-row flex-wrap items-end justify-between gap-4">
              <View class="gap-1">
                <Eyebrow color={COLORS.sage}>KNOWN FOR</Eyebrow>
                <Text style={{ fontFamily: "Songti SC", fontSize: 26, color: COLORS.text }}>相关作品</Text>
              </View>
              <View class="flex-row items-center gap-2">
                <Text style={{ fontSize: 9, color: COLORS.faint }}>海报</Text>
                <Chip label="小" active={props.posterScale === "compact"} onPress={() => props.onPosterScale("compact")} />
                <Chip label="中" active={props.posterScale === "standard"} onPress={() => props.onPosterScale("standard")} />
                <Chip label="大" active={props.posterScale === "large"} onPress={() => props.onPosterScale("large")} />
              </View>
            </View>

            <View class="gap-3 rounded-[16px] border border-[#2e281f] p-4" style={{ backgroundColor: "#15120e" }}>
              <View class="flex-row flex-wrap items-center gap-2">
                <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1.2 }}>类型</Text>
                <Chip label="全部" active={typeFilter() === "all"} onPress={() => chooseType("all")} count={typeCount("all")} />
                <Chip label="电影" active={typeFilter() === "movie"} onPress={() => chooseType("movie")} color={COLORS.amber} count={typeCount("movie")} />
                <Chip label="剧集" active={typeFilter() === "tv"} onPress={() => chooseType("tv")} color={COLORS.sage} count={typeCount("tv")} />
                <Chip label="图书" active={typeFilter() === "book"} onPress={() => chooseType("book")} color={COLORS.clay} count={typeCount("book")} />
              </View>
              <View class="flex-row flex-wrap items-center gap-2">
                <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1.2 }}>年代</Text>
                <Each of={DECADES} key={(d: any) => d.key}>
                  {(d) => (
                    <Chip label={d().label} active={decadeFilter() === d().key} onPress={() => chooseDecade(d().key)} count={decadeCount(d().key)} />
                  )}
                </Each>
              </View>
            </View>

            <View class="flex-row items-center justify-between">
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{filteredWorks().length} 部 · 点击进入作品详情</Text>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>{filteredWorks().filter((w) => w.work_id).length} 部已在馆藏</Text>
            </View>

            {filteredWorks().length ? (
              <View
                class="grid gap-x-5 gap-y-8"
                classList={{
                  "grid-cols-4 md:grid-cols-6 xl:grid-cols-8": props.posterScale === "compact",
                  "grid-cols-3 md:grid-cols-4 xl:grid-cols-6": props.posterScale !== "compact" && props.posterScale !== "large",
                  "grid-cols-2 md:grid-cols-3 xl:grid-cols-4": props.posterScale === "large",
                }}
              >
                <Each of={filteredWorks()} key={(w: PersonWork) => (w.douban_id || w.title) + w.media_type}>
                  {(w) => (
                    <View testID={`person-work-${w().douban_id || w().title}`} onPress={() => openWork(w())} role="button" class="gap-2 active:opacity-75">
                      <Cover work={{ ...w(), entry: null } as any} ratio={0.68} rounded={12} />
                      <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 14, color: COLORS.text }}>{w().title}</Text>
                      <Text class="truncate" style={{ fontSize: 9, color: COLORS.faint }}>{[w().year, w().type_label || (w().media_type === "tv" ? "剧集" : w().media_type === "book" ? "图书" : "电影")].filter(Boolean).join("  ·  ")}</Text>
                      <View class="flex-row items-center justify-between">
                        <RatingLine work={{ ...w(), entry: null } as any} compact sources={props.ratingSources} />
                        {w().work_id ? <Text style={{ fontSize: 8, color: COLORS.sage }}>已在馆藏</Text> : <Text style={{ fontSize: 8, color: COLORS.amber }}>预览</Text>}
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            ) : (
              <View class="items-center justify-center gap-2 rounded-[16px] border border-dashed border-[#3b3328] py-14">
                <Text style={{ fontSize: 12, color: COLORS.muted }}>这个筛选下没有作品</Text>
                <Text style={{ fontSize: 9, color: COLORS.faint }}>换一个年代或类型试试</Text>
              </View>
            )}
          </View>
        </View>
      ) : (
        <View class="items-center justify-center gap-3 py-20">
          <Text style={{ fontFamily: "Songti SC", fontSize: 24, color: COLORS.text }}>没有找到这位演员</Text>
          <Text style={{ fontSize: 11, color: COLORS.muted }}>{error() || "豆瓣人物搜索没有返回匹配结果。"}</Text>
        </View>
      )}

      <If when={preview()}>
        <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 70 }}>
          <View onPress={() => preview.set(null)} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,7,5,0.82)" }} />
          <View class="items-center" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, paddingTop: 80, paddingHorizontal: 18 }}>
            <View class="w-full gap-4 rounded-[22px] border border-[#5b4a32] p-5" style={{ maxWidth: 760, backgroundColor: "#18140f", boxShadow: "0 30px 90px rgba(0,0,0,0.65)" }}>
              <View class="flex-row items-center justify-between">
                <Eyebrow color={COLORS.amber}>WORK PREVIEW</Eyebrow>
                <View onPress={() => preview.set(null)} role="button"><Text style={{ fontSize: 10, color: COLORS.muted }}>关闭</Text></View>
              </View>
              <Scroll style={{ maxHeight: 520 }} scrollbar={false}>
                <View class="gap-4">
                  <View class="flex-row gap-4 items-start">
                    <View style={{ width: 100, flexShrink: 0 }}><Cover work={preview()!} ratio={0.68} rounded={9} /></View>
                    <View class="flex-1 gap-2 min-w-0">
                      <Text style={{ fontFamily: "Songti SC", fontSize: 28, color: COLORS.text }}>{preview()!.title}</Text>
                      <Text style={{ fontSize: 10, color: COLORS.muted }}>{[preview()!.year, preview()!.creator].filter(Boolean).join(" · ")}</Text>
                      <RatingLine work={preview()!} />
                    </View>
                  </View>
                  <Text style={{ fontSize: 12, lineHeight: 22, color: "#c3b7a5" }}>{preview()!.summary || "暂无简介。"}</Text>
                  <View class="flex-row gap-2">
                    <Button label={adding() ? "加入中…" : "＋ 加入想看"} onPress={add} disabled={adding()} />
                    <Button label="关闭" tone="line" onPress={() => preview.set(null)} />
                  </View>
                </View>
              </Scroll>
            </View>
          </View>
        </View>
      </If>
    </View>
  );
}
