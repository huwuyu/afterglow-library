import { Text, View, computed, signal } from "nsh";
import { Button, Chip, COLORS, EmptyState, Eyebrow, SectionTitle, WorkCard } from "./ui";
import type { MediaType, Stats, Work } from "../lib/types";

export function Library(props: {
  works: Work[];
  stats: Stats;
  onOpen: (id: number) => void;
  onImport: () => void;
}) {
  const typeFilter = signal<string>("all");
  const statusFilter = signal<string>("all");
  const filtered = computed(() => {
    const t = typeFilter();
    const s = statusFilter();
    return props.works.filter((w) => {
      if (t !== "all" && w.media_type !== t) return false;
      if (s !== "all" && w.entry?.status !== s) return false;
      return true;
    });
  });

  const typeCount = (t: string) => t === "all" ? props.stats.total : (props.stats.by_type[t]?.total ?? 0);
  const statusLabelFor = (status: string) => {
    const t = typeFilter();
    if (status === "done") {
      if (t === "book") return "已读";
      if (t === "music") return "已听";
      if (t === "movie" || t === "tv") return "已看";
      return "已完成";
    }
    if (status === "wish") {
      if (t === "book") return "想读";
      if (t === "music") return "想听";
      if (t === "all") return "待看 / 待读";
      return "想看";
    }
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
          <Text style={{ fontSize: 12, lineHeight: 21, color: COLORS.muted, maxWidth: 540 }}>
            电影、剧集、音乐与书。一个不催促你的私人档案库，记录看过、想看的，也记录那些让你停下来的句子。
          </Text>
        </View>
        <View class="gap-2 items-end">
          <Button label="＋ 从豆瓣导入" onPress={props.onImport} />
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 0.4 }}>支持 Cookie / Token 登录</Text>
        </View>
      </View>

      <View class="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <StatCard label="全部藏品" value={String(props.stats.total)} suffix="件" note={`${props.stats.by_type.movie?.total ?? 0} 电影 · ${props.stats.by_type.tv?.total ?? 0} 剧集 · ${props.stats.by_type.music?.total ?? 0} 音乐 · ${props.stats.by_type.book?.total ?? 0} 图书`} accent={COLORS.amber} />
        <StatCard label="已完成" value={String(props.stats.status.done ?? 0)} suffix="件" note={`其中 ${props.stats.favorites} 件标为心爱`} accent={COLORS.sage} />
        <StatCard label="待看 / 待读" value={String((props.stats.status.wish ?? 0) + (props.stats.status.doing ?? 0))} suffix="件" note="下一次打开的理由" accent={COLORS.clay} />
        <StatCard label="平均评分" value={props.stats.avg_rating ? props.stats.avg_rating.toFixed(2) : "—"} suffix="/ 5" note={`${props.stats.rated} 次打分 · ${props.stats.reviews} 条评论`} accent={COLORS.plum} />
      </View>

      <View class="gap-4">
        <View class="flex-row flex-wrap items-center justify-between gap-4">
          <View class="flex-row flex-wrap items-center gap-2">
            <Chip label="全部" active={typeFilter() === "all"} onPress={() => typeFilter.set("all")} count={typeCount("all")} />
            <Chip label="电影" active={typeFilter() === "movie"} onPress={() => typeFilter.set("movie")} color={COLORS.amber} count={typeCount("movie")} />
            <Chip label="剧集" active={typeFilter() === "tv"} onPress={() => typeFilter.set("tv")} color={COLORS.sage} count={typeCount("tv")} />
            <Chip label="音乐" active={typeFilter() === "music"} onPress={() => typeFilter.set("music")} color={COLORS.plum} count={typeCount("music")} />
            <Chip label="图书" active={typeFilter() === "book"} onPress={() => typeFilter.set("book")} color={COLORS.clay} count={typeCount("book")} />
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

        <View class="flex-row items-center justify-between">
          <Text style={{ fontSize: 10, color: COLORS.faint, letterSpacing: 0.6 }}>
            {String(filtered().length).padStart(2, "0")} 件作品
          </Text>
          <Text style={{ fontSize: 9, color: "#5d5346", letterSpacing: 1 }}>按年份 · 从新到旧</Text>
        </View>

        {filtered().length ? (
          <View class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-8">
            <Each of={filtered()} key={(work: Work) => work.id}>
              {(work) => <WorkCard work={work()} onOpen={props.onOpen} />}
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
      <Text class="truncate" style={{ fontSize: 9, color: "#756b5d" }}>{props.note}</Text>
    </View>
  );
}
