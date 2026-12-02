import { Scroll, Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import { addWork, asset, previewWork, searchWorks } from "../lib/api";
import type { SearchResult, Work } from "../lib/types";
import { Button, ClampedText, COLORS, Cover, Eyebrow } from "./ui";

const TYPES = [
  { key: "movie", label: "电影" },
  { key: "tv", label: "剧集" },
  { key: "book", label: "图书" },
];

export function SearchOverlay(props: {
  query: string;
  onQueryChange: (value: string) => void;
  onClose: () => void;
  onAdded: (id: number) => void;
  onOpenResult?: (item: SearchResult) => void;
  notify: (message: string) => void;
}) {
  const type = signal("movie");
  const results = signal<SearchResult[]>([]);
  const loading = signal(false);
  const error = signal("");
  const adding = signal<number | null>(null);
  const searched = signal(false);
  const preview = signal<Work | null>(null);
  const previewLoading = signal(false);
  const previewError = signal("");

  const run = async () => {
    if (!props.query.trim()) return;
    loading.set(true);
    error.set("");
    searched.set(true);
    try {
      const data = await searchWorks(props.query.trim(), type());
      results.set(data.results || []);
    } catch (e: any) {
      error.set(e?.message || "搜索失败");
      results.set([]);
    } finally {
      loading.set(false);
    }
  };

  const openPreview = async (item: SearchResult) => {
    previewError.set("");
    previewLoading.set(true);
    try {
      const res = await previewWork(item.media_type, item.douban_id || "", item.title, item.year || 0);
      preview.set(res.work);
    } catch (e: any) {
      previewError.set(e?.message || "无法读取简介");
      preview.set({ ...item, entry: null, genres: item.genres || [], summary: item.summary || "暂无简介。" } as any);
    } finally {
      previewLoading.set(false);
    }
  };

  if (props.query.trim()) void run();

  const add = async (item: any, status = "wish") => {
    if (item.in_library) return;
    adding.set(Number(item.douban_id || 0));
    try {
      const res = await addWork({
        media_type: item.media_type,
        douban_id: item.douban_id || null,
        title: item.title,
        year: item.year,
        creator: item.creator,
        summary: item.summary,
        cover_url: item.cover_url,
        genres: item.genres || [],
        status,
        enrich: true,
        sync_remote: true,
      });
      const id = res.work?.id;
      results.update((list) => list.map((x) => x.douban_id === item.douban_id ? { ...x, in_library: true, library_id: id } : x));
      props.notify(`《${item.title}》已加入${status === "done" ? "看过" : "想看"}`);
      preview.set(null);
      if (id) props.onAdded(id);
    } catch (e: any) {
      props.notify(e?.message || "加入失败");
    } finally {
      adding.set(null);
    }
  };

  return (
    <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 60 }}>
      <View onPress={props.onClose} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,7,5,0.78)" }} />
      <View class="items-center" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, paddingTop: 70, paddingHorizontal: 18 }}>
        <View
          class="w-full gap-4 rounded-[22px] border border-[#4b4030] p-5"
          style={{ maxWidth: 760, backgroundColor: "#18140f", boxShadow: "0 30px 90px rgba(0,0,0,0.6)" }}
        >
          <View class="flex-row items-center justify-between gap-3">
            <View class="gap-1">
              <Eyebrow color={COLORS.amber}>SEARCH DOUBAN</Eyebrow>
              <Text style={{ fontFamily: "Songti SC", fontSize: 24, color: COLORS.text }}>找一部作品</Text>
            </View>
            <View onPress={props.onClose} role="button" class="rounded-full border border-[#3d3427] px-3 py-1.5 active:opacity-60" style={{ cursor: "pointer" }}>
              <Text style={{ fontSize: 10, color: COLORS.muted }}>关闭</Text>
            </View>
          </View>

          <View class="flex-row items-center gap-2">
            <Input
              testID="search-input"
              value={props.query}
              onChange={({ value }) => props.onQueryChange(value)}
              onSubmit={() => run()}
              autoFocus
              returnKeyType="search"
              placeholder="输入电影、剧集或书名…"
              style={{
                flex: 1,
                borderWidth: 1,
                borderColor: "#4a3e2d",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 12,
                fontSize: 14,
                color: COLORS.text,
                backgroundColor: "#100e0b",
              }}
            />
            {props.query ? (
              <View
                testID="search-clear"
                onPress={() => { props.onQueryChange(""); results.set([]); searched.set(false); preview.set(null); }}
                role="button"
                class="rounded-full border border-[#3d3427] px-3 py-2" style={{ cursor: "pointer" }}>
                <Text style={{ fontSize: 9, color: COLORS.muted }}>清除</Text>
              </View>
            ) : null}
            <Button testID="search-submit" label={loading() ? "搜索中…" : "搜索"} onPress={run} disabled={loading()} />
          </View>

          <View class="flex-row flex-wrap gap-2">
            {TYPES.map((t) => (
              <View
                onPress={() => { type.set(t.key); if (searched()) run(); }}
                role="button"
                class="rounded-full border px-3 py-1.5"
                style={{ cursor: "pointer",
                  borderColor: type() === t.key ? COLORS.amber : COLORS.line,
                  backgroundColor: type() === t.key ? "#2a2115" : "transparent",
                }}
              >
                <Text style={{ fontSize: 10, color: type() === t.key ? COLORS.amber : COLORS.muted }}>{t.label}</Text>
              </View>
            ))}
            <View class="flex-1" />
            <Text style={{ fontSize: 9, color: COLORS.faint }}>结果来自豆瓣；加入时自动补 IMDb</Text>
          </View>

          {error() ? <Text style={{ fontSize: 10, color: COLORS.clay }}>{error()}</Text> : null}

          <Scroll style={{ maxHeight: 470, minHeight: 180 }} scrollbar={false}>
            <View class="gap-2">
              {loading() ? (
                <View class="items-center justify-center py-16 gap-2">
                  <Text style={{ fontSize: 11, color: COLORS.muted }}>正在搜索豆瓣…</Text>
                  <Text style={{ fontSize: 9, color: COLORS.faint }}>若触发频率限制，会自动切换到 HTML 搜索</Text>
                </View>
              ) : results().length ? (
                <Each of={results()} key={(item: SearchResult) => (item.douban_id || item.title) + item.media_type}>
                  {(item) => (
                  <View
                    class="flex-row items-center gap-3 rounded-[14px] border border-[#2f281f] p-2.5"
                    style={{ backgroundColor: "#13110d" }}
                  >
                    <View
                      testID={`search-result-${item().douban_id || item().title}`}
                      onPress={() => {
                      if (typeof props.onOpenResult === "function") props.onOpenResult(item());
                      else void openPreview(item());
                    }}
                      role="button"
                      class="flex-row items-center gap-3 flex-1 active:opacity-75" style={{ cursor: "pointer" }}>
                      <View style={{ width: 46, flexShrink: 0 }}>
                        <Cover work={{ ...item(), entry: null } as any} ratio={0.7} rounded={7} />
                      </View>
                      <View class="flex-1 gap-1 min-w-0">
                        <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 16, color: COLORS.text }}>{item().title}</Text>
                        <Text style={{ fontSize: 9, color: COLORS.faint }}>{[item().year, item().creator].filter(Boolean).join(" · ")}</Text>
                        <View class="flex-row items-center gap-3">
                          <Text style={{ fontSize: 9, color: COLORS.sage }}>{item().type_label}</Text>
                          {item().douban_rating ? <Text style={{ fontSize: 9, color: COLORS.amber }}>豆瓣 {item().douban_rating!.toFixed(1)}</Text> : null}
                        </View>
                      </View>
                    </View>
                    {item().in_library ? (
                      <Text style={{ fontSize: 9, color: COLORS.sage }}>已收藏</Text>
                    ) : (
                      <Button
                        label={adding() === Number(item().douban_id) ? "加入中…" : "＋ 想看"}
                        small
                        tone="line"
                        onPress={() => add(item())}
                        disabled={adding() !== null}
                      />
                    )}
                  </View>
                  )}
                </Each>
              ) : (
                <View class="items-center justify-center py-14 gap-2">
                  <Text style={{ fontSize: 11, color: COLORS.muted }}>{searched() ? "没有找到，换个关键词试试" : "输入作品名，按回车搜索"}</Text>
                  <Text style={{ fontSize: 9, color: COLORS.faint }}>支持中文名、原名、导演 / 作者 / 音乐人</Text>
                </View>
              )}
            </View>
          </Scroll>
        </View>
      </View>

      <If when={preview()}>
        <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 70 }}>
          <View onPress={() => preview.set(null)} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,7,5,0.8)" }} />
          <View class="items-center" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, paddingTop: 55, paddingHorizontal: 18 }}>
            <View class="w-full gap-4 rounded-[22px] border border-[#5b4a32] p-5" style={{ maxWidth: 780, backgroundColor: "#18140f", boxShadow: "0 30px 90px rgba(0,0,0,0.65)" }}>
              <View class="flex-row items-center justify-between gap-3">
                <View class="gap-1">
                  <Eyebrow color={COLORS.amber}>LIVE PREVIEW · DOUBAN + IMDb</Eyebrow>
                  <Text style={{ fontFamily: "Songti SC", fontSize: 14, color: COLORS.muted }}>作品详情（未加入馆藏）</Text>
                </View>
                <View onPress={() => preview.set(null)} role="button" class="rounded-full border border-[#3d3427] px-3 py-1.5" style={{ cursor: "pointer" }}>
                  <Text style={{ fontSize: 10, color: COLORS.muted }}>关闭</Text>
                </View>
              </View>
              <Scroll style={{ maxHeight: 560 }} scrollbar={false}>
                <View class="gap-4">
                  <View class="flex-row items-start gap-5">
                    <View style={{ width: 112, flexShrink: 0 }}>
                      <Cover work={preview()!} ratio={0.68} rounded={12} />
                    </View>
                    <View class="flex-1 gap-2 min-w-0">
                      <Text style={{ fontFamily: "Songti SC", fontSize: 30, lineHeight: 38, color: COLORS.text, fontWeight: "600" }}>{preview()!.title}</Text>
                      <Text style={{ fontSize: 10, color: COLORS.muted }}>{[preview()!.year, preview()!.creator].filter(Boolean).join("  ·  ")}</Text>
                      <View class="flex-row flex-wrap items-center gap-3">
                        {preview()!.douban_rating ? <Text style={{ fontSize: 10, color: COLORS.sage }}>豆瓣 {preview()!.douban_rating!.toFixed(1)}</Text> : null}
                        {preview()!.imdb_rating ? <Text style={{ fontSize: 10, color: COLORS.amber }}>IMDb {preview()!.imdb_rating!.toFixed(1)}</Text> : null}
                        <Text style={{ fontSize: 9, color: COLORS.faint }}>{preview()!.type_label}</Text>
                      </View>
                      <View class="flex-row flex-wrap gap-2">
                        <Each of={preview()!.genres || []} key={(g: string) => g}>
                          {(g) => <Text style={{ fontSize: 9, color: COLORS.muted, borderWidth: 1, borderColor: COLORS.line, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 }}>{g()}</Text>}
                        </Each>
                      </View>
                    </View>
                  </View>
                  <ClampedText text={preview()!.summary || "暂无简介。"} lines={6} fontSize={12} lineHeight={22} color="#c3b7a5" label="简介 · 全文" />
                  {previewError() ? <Text style={{ fontSize: 9, color: COLORS.clay }}>{previewError()}</Text> : null}
                  <View class="flex-row flex-wrap gap-2">
                    <Button label="＋ 加入想看" onPress={() => add(preview(), "wish")} disabled={adding() !== null || !!preview()!.entry} />
                    <Button label="✓ 标记看过" tone="line" onPress={() => add(preview(), "done")} disabled={adding() !== null || !!preview()!.entry} />
                    {preview()!.entry ? <Text style={{ fontSize: 9, color: COLORS.sage }}>已在馆藏中</Text> : null}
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
