import { Text, View, computed, signal } from "nsh";
import { Button, Chip, COLORS, EmptyState, Eyebrow, WorkCard } from "./ui";
import type { Stats, Work } from "../lib/types";

const DECADES = [
  { key: "all", label: "全部年代" },
  { key: "2020", label: "2020s" },
  { key: "2010", label: "2010s" },
  { key: "2000", label: "2000s" },
  { key: "1990", label: "1990s" },
  { key: "1980", label: "1980s" },
  { key: "older", label: "更早" },
];

export function Library(props: {
  works: Work[];
  stats: Stats;
  posterScale: string;
  ratingSources: string[];
  hoverDelay: number;
  onPosterScale: (scale: string) => void;
  onOpen: (id: number) => void;
  onImport: () => void;
}) {
  const section = signal<"movie" | "book">("movie");
  const typeFilter = signal<string>("all");
  const statusFilter = signal<string>("all");
  const decadeFilter = signal<string>("all");
  const genreFilter = signal<string>("all");
  const baseWorks = computed(() => {
    const sec = section();
    const t = typeFilter();
    return props.works.filter((w) => {
      if (w.entry?.status === "browsed") return false;
      if (sec === "book" && w.media_type !== "book") return false;
      if (sec === "movie" && w.media_type !== "movie" && w.media_type !== "tv") return false;
      if (t !== "all" && w.media_type !== t) return false;
      return true;
    });
  });
  const filtered = computed(() => {
    const d = decadeFilter();
    const g = genreFilter();
    const s = statusFilter();
    return baseWorks().filter((w) => {
      if (d !== "all") {
        const y = Number(w.year || 0);
        if (d === "older" ? !(y > 0 && y < 1980) : Math.floor(y / 10) * 10 !== Number(d)) return false;
      }
      if (g !== "all" && !(w.genres || []).includes(g)) return false;
      if (s !== "all" && w.entry?.status !== s) return false;
      return true;
    });
  });
  const genreOptions = computed(() => {
    const counts: Record<string, number> = {};
    for (const w of baseWorks()) {
      for (const g of w.genres || []) counts[g] = (counts[g] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([name, count]) => ({ name, count }));
  });
  const decadeCount = (key: string) => {
    if (key === "all") return baseWorks().length;
    return baseWorks().filter((w) => {
      const y = Number(w.year || 0);
      return key === "older" ? y > 0 && y < 1980 : Math.floor(y / 10) * 10 === Number(key);
    }).length;
  };
  const activeFilterCount = () => (decadeFilter() !== "all" ? 1 : 0) + (genreFilter() !== "all" ? 1 : 0) + (statusFilter() !== "all" ? 1 : 0);
  const resetFilters = () => { decadeFilter.set("all"); genreFilter.set("all"); statusFilter.set("all"); };

  const movieCount = () => (props.stats.by_type.movie?.total ?? 0) + (props.stats.by_type.tv?.total ?? 0);
  const bookCount = () => props.stats.by_type.book?.total ?? 0;
  const typeCount = (t: string) => {
    if (t === "all") return section() === "movie" ? movieCount() : bookCount();
    if (t === "book") return bookCount();
    return props.stats.by_type[t]?.total ?? 0;
  };
  const statusLabelFor = (status: string) => {
    const book = section() === "book";
    if (status === "done") return book ? "已读" : "已看";
    if (status === "wish") return book ? "想读" : "想看";
    if (status === "doing") return "进行中";
    return "搁置";
  };

  return (
    <View class="flex-1 gap-8 p-6 md:p-9">
      <View class="flex-row items-start justify-between gap-8">
        <View class="gap-3 flex-1">
          <Eyebrow color={COLORS.amber}>THE LIBRARY · 01</Eyebrow>
          <Text style={{ fontFamily: "Songti SC", fontSize: 42, lineHeight: 52, color: COLORS.text, fontWeight: "600" }}>
            把所有喜欢过的，<Text style={{ color: COLORS.amber }}>留在手边。</Text>
          </Text>
          <Text style={{ fontSize: 12, lineHeight: 21, color: COLORS.muted, maxWidth: 560 }}>
            电影、剧集与书。一个不催促你的私人档案库，记录看过、想看的，也记录那些让你停下来的句子。音乐暂时收进抽屉，先把影像与文字整理好。
          </Text>
        </View>
        <View class="gap-2 items-end">
          <Button label="豆瓣账户 / 同步" onPress={props.onImport} />
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 0.4 }}>支持 Cookie / Token 登录</Text>
        </View>
      </View>

      <View class="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <StatCard label={section() === "movie" ? "影视藏品" : "图书藏品"} value={String(section() === "movie" ? movieCount() : bookCount())} suffix="件" note={section() === "movie" ? `${props.stats.by_type.movie?.total ?? 0} 电影 · ${props.stats.by_type.tv?.total ?? 0} 剧集` : `${bookCount()} 本已编目`} accent={COLORS.amber} />
        <StatCard label="已完成" value={String(props.stats.status.done ?? 0)} suffix="件" note={`${props.stats.favorites} 件标为心爱`} accent={COLORS.sage} />
        <StatCard label="待看 / 待读" value={String((props.stats.status.wish ?? 0) + (props.stats.status.doing ?? 0))} suffix="件" note="下一次打开的理由" accent={COLORS.clay} />
        <StatCard label="平均评分" value={props.stats.avg_rating ? props.stats.avg_rating.toFixed(2) : "—"} suffix="/ 10" note={`${props.stats.rated} 次打分 · ${props.stats.reviews} 条评论`} accent={COLORS.plum} />
      </View>

      <View class="gap-4">
        <View class="flex-row flex-wrap items-center justify-between gap-4">
          <View class="flex-row items-center gap-2 rounded-full border border-[#3b3228] p-1" style={{ backgroundColor: "#15120e" }}>
            <View
              testID="library-movies"
              onPress={() => { section.set("movie"); typeFilter.set("all"); resetFilters(); }}
              role="button"
              class="rounded-full px-4 py-2"
              style={{ cursor: "pointer", backgroundColor: section() === "movie" ? COLORS.text : "transparent" }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: section() === "movie" ? "#17130e" : COLORS.muted }}>
                电影 · 剧集  {String(movieCount()).padStart(2, "0")}
              </Text>
            </View>
            <View
              testID="library-books"
              onPress={() => { section.set("book"); typeFilter.set("all"); resetFilters(); }}
              role="button"
              class="rounded-full px-4 py-2"
              style={{ cursor: "pointer", backgroundColor: section() === "book" ? COLORS.text : "transparent" }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: section() === "book" ? "#17130e" : COLORS.muted }}>
                图书  {String(bookCount()).padStart(2, "0")}
              </Text>
            </View>
          </View>

          <View class="flex-row items-center gap-2">
            <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 0.6 }}>海报</Text>
            <Chip label="小" active={props.posterScale === "tiny"} onPress={() => props.onPosterScale("tiny")} />
            <Chip label="中" active={props.posterScale === "compact"} onPress={() => props.onPosterScale("compact")} />
            <Chip label="大" active={props.posterScale === "standard"} onPress={() => props.onPosterScale("standard")} />
          </View>
        </View>

        <View class="flex-row flex-wrap items-center justify-between gap-4">
          <View class="flex-row flex-wrap items-center gap-2">
            {section() === "movie" ? (
              <>
                <Chip label="全部" active={typeFilter() === "all"} onPress={() => { typeFilter.set("all"); decadeFilter.set("all"); genreFilter.set("all"); }} count={typeCount("all")} />
                <Chip label="电影" active={typeFilter() === "movie"} onPress={() => { typeFilter.set("movie"); decadeFilter.set("all"); genreFilter.set("all"); }} color={COLORS.amber} count={typeCount("movie")} />
                <Chip label="剧集" active={typeFilter() === "tv"} onPress={() => { typeFilter.set("tv"); decadeFilter.set("all"); genreFilter.set("all"); }} color={COLORS.sage} count={typeCount("tv")} />
              </>
            ) : (
              <Chip label="全部图书" active onPress={() => {}} count={bookCount()} color={COLORS.clay} />
            )}
          </View>
          <View class="flex-row flex-wrap items-center gap-2">
            {["all", "done", "wish", "doing"].map((s) => (
              <Chip
                label={s === "all" ? "全部状态" : statusLabelFor(s)}
                active={statusFilter() === s}
                onPress={() => statusFilter.set(s)}
              />
            ))}
          </View>
        </View>

        <View class="gap-3 rounded-[16px] border border-[#2e281f] p-4" style={{ backgroundColor: "#15120e" }}>
          <View class="flex-row items-center justify-between gap-3">
            <View class="flex-row items-center gap-2">
              <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1.4 }}>年代</Text>
              <Each of={DECADES} key={(d: any) => d.key}>
                {(d) => (
                  <Chip
                    testID={`decade-${d().key}`}
                    label={d().label}
                    active={decadeFilter() === d().key}
                    onPress={() => decadeFilter.set(d().key)}
                    count={decadeCount(d().key)}
                    color={COLORS.sage}
                  />
                )}
              </Each>
            </View>
            {activeFilterCount() ? (
              <View onPress={resetFilters} role="button" class="rounded-full border border-[#4a3d2a] px-2.5 py-1" style={{ cursor: "pointer" }}>
                <Text style={{ fontSize: 9, color: COLORS.amber }}>清除筛选</Text>
              </View>
            ) : null}
          </View>
          <View class="flex-row items-start gap-2">
            <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1.4, marginTop: 8 }}>类型</Text>
            <View class="flex-row flex-wrap gap-2 flex-1">
              <Chip label="全部类型" active={genreFilter() === "all"} onPress={() => genreFilter.set("all")} />
              <Each of={genreOptions()} key={(g: any) => g.name}>
                {(g) => (
                  <Chip
                    testID={`genre-${g().name}`}
                    label={g().name}
                    active={genreFilter() === g().name}
                    onPress={() => genreFilter.set(g().name)}
                    count={g().count}
                    color={COLORS.plum}
                  />
                )}
              </Each>
            </View>
          </View>
        </View>

        <View class="flex-row items-center justify-between">
          <Text style={{ fontSize: 10, color: COLORS.faint, letterSpacing: 0.6 }}>
            {String(filtered().length).padStart(2, "0")} 件作品
          </Text>
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 1 }}>按年份 · 从新到旧</Text>
        </View>

        {filtered().length ? (
          <View
            class="grid gap-x-5 gap-y-8"
            classList={{
              "grid-cols-5 md:grid-cols-8 xl:grid-cols-10": props.posterScale === "tiny",
              "grid-cols-4 md:grid-cols-6 xl:grid-cols-8": props.posterScale === "compact",
              "grid-cols-3 md:grid-cols-4 xl:grid-cols-6": props.posterScale !== "tiny" && props.posterScale !== "compact",
            }}
          >
            <Each of={filtered()} key={(work: Work) => work.id}>
              {(work) => <WorkCard work={work()} onOpen={props.onOpen} sources={props.ratingSources} hoverDelay={props.hoverDelay} compactHover={props.posterScale === "tiny"} denseRatings />}
            </Each>
          </View>
        ) : (
          <EmptyState
            title="这里还没有作品"
            hint="换一个筛选条件，或者从豆瓣导入你的收藏。也可以先用搜索添加一部。"
            action={<Button label="去豆瓣导入" onPress={props.onImport} />}
          />
        )}
      </View>

      <View class="flex-row flex-wrap items-center justify-between gap-4 border-t border-[#2b251d] pt-6">
        <View class="gap-1">
          <Eyebrow>FROM THE MARGINS</Eyebrow>
          <Text style={{ fontFamily: "Songti SC", fontSize: 16, color: COLORS.text }}>
            “我把电影当作一种记日记的方式。”
          </Text>
        </View>
        <Text style={{ fontSize: 9, color: COLORS.faint }}>— 一条没有署名的批注</Text>
      </View>
    </View>
  );
}

function StatCard(props: { label: string; value: string; suffix: string; note: string; accent: string }) {
  return (
    <View class="gap-3 rounded-[18px] border border-[#2e281f] p-4" style={{ backgroundColor: "#17140f" }}>
      <View class="flex-row items-center justify-between">
        <Text style={{ fontSize: 9, letterSpacing: 1.8, color: COLORS.faint }}>{props.label}</Text>
        <View style={{ width: 6, height: 6, borderRadius: 6, backgroundColor: props.accent }} />
      </View>
      <View class="flex-row items-baseline gap-1">
        <Text style={{ fontFamily: "Iowan Old Style", fontSize: 31, color: COLORS.text, fontWeight: "600" }}>{props.value}</Text>
        <Text style={{ fontSize: 10, color: COLORS.faint }}>{props.suffix}</Text>
      </View>
    </View>
  );
}
