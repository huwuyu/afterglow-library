import { Scroll, Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import { addWork, asset, searchWorks } from "../lib/api";
import type { SearchResult } from "../lib/types";
import { Button, COLORS, Cover, Eyebrow } from "./ui";

const TYPES = [
  { key: "movie", label: "电影" },
  { key: "tv", label: "剧集" },
  { key: "music", label: "音乐" },
  { key: "book", label: "图书" },
];

export function SearchOverlay(props: {
  onClose: () => void;
  onAdded: (id: number) => void;
  notify: (message: string) => void;
}) {
  const q = signal("");
  const type = signal("movie");
  const results = signal<SearchResult[]>([]);
  const loading = signal(false);
  const error = signal("");
  const adding = signal<number | null>(null);
  const searched = signal(false);

  const run = async () => {
    if (!q().trim()) return;
    loading.set(true);
    error.set("");
    searched.set(true);
    try {
      const data = await searchWorks(q().trim(), type());
      results.set(data.results || []);
    } catch (e: any) {
      error.set(e?.message || "搜索失败");
      results.set([]);
    } finally {
      loading.set(false);
    }
  };

  const add = async (item: SearchResult) => {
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
        status: "wish",
        enrich: true,
      });
      const id = res.work?.id;
      results.update((list) => list.map((x) => x.douban_id === item.douban_id ? { ...x, in_library: true, library_id: id } : x));
      props.notify(`《${item.title}》已加入想看`);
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
            <View onPress={props.onClose} role="button" class="rounded-full border border-[#3d3427] px-3 py-1.5 active:opacity-60">
              <Text style={{ fontSize: 10, color: COLORS.muted }}>关闭</Text>
            </View>
          </View>

          <View class="flex-row items-center gap-2">
            <Input
              value={q()}
              onChange={({ value }) => q.set(value)}
              onSubmit={() => run()}
              autoFocus
              returnKeyType="search"
              placeholder="输入电影、剧集、专辑或书名…"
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
            <Button label={loading() ? "搜索中…" : "搜索"} onPress={run} disabled={loading()} />
          </View>

          <View class="flex-row flex-wrap gap-2">
            {TYPES.map((t) => (
              <View
                onPress={() => { type.set(t.key); if (searched()) run(); }}
                role="button"
                class="rounded-full border px-3 py-1.5"
                style={{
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
                    <View style={{ width: 46, flexShrink: 0 }}>
                      <Cover work={{ ...item(), entry: null } as any} ratio={0.7} rounded={7} />
                    </View>
                    <View class="flex-1 gap-1 min-w-0">
                      <Text class="line-clamp-1" style={{ fontFamily: "Songti SC", fontSize: 16, color: COLORS.text }}>{item().title}</Text>
                      <Text style={{ fontSize: 9, color: COLORS.faint }}>{[item().year, item().creator].filter(Boolean).join(" · ")}</Text>
                      <View class="flex-row items-center gap-3">
                        <Text style={{ fontSize: 8, color: COLORS.sage }}>{item().type_label}</Text>
                        {item().douban_rating ? <Text style={{ fontSize: 9, color: COLORS.amber }}>豆瓣 {item().douban_rating!.toFixed(1)}</Text> : null}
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
    </View>
  );
}
