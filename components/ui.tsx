import { Image, Text, View, signal } from "nsh";
import { asset, mediaLabel, statusLabel } from "../lib/api";
import type { MediaType, Work } from "../lib/types";

export const COLORS = {
  bg: "#0f0e0c",
  panel: "#17140f",
  card: "#1b1813",
  card2: "#211d17",
  line: "#302a21",
  line2: "#40382c",
  // Unfilled star at #40382c sat at 1.63:1 — invisible on the detail card, so a
  // half-star score could not be read. 3.36:1 clears the 3:1 non-text minimum.
  starEmpty: "#726656",
  text: "#f2ebde",
  muted: "#9c9283",
  // Raised from #6f675b: that value sat at 3.46:1 on the canvas and failed WCAG AA.
  // #918777 clears AA on all four surfaces (4.74–5.45).
  faint: "#918777",
  amber: "#e0a45a",
  amberSoft: "#f1c98d",
  sage: "#8fae9d",
  clay: "#c97961",
  blue: "#91a9c2",
  plum: "#b89ac4",
};

export function mediaColor(type: MediaType): string {
  return ({ movie: COLORS.amber, tv: COLORS.sage, music: COLORS.plum, book: COLORS.clay } as Record<string, string>)[type] || COLORS.amber;
}

export function statusColor(status: string): string {
  return ({ done: COLORS.sage, wish: COLORS.amber, doing: COLORS.blue, dropped: COLORS.faint, browsed: COLORS.plum } as Record<string, string>)[status] || COLORS.muted;
}

export function BrandMark(props: { size?: number }) {
  return (
    <View class="flex-row items-center gap-3">
      <View
        class="rounded-full"
        style={{ width: props.size ?? 34, height: props.size ?? 34, backgroundColor: COLORS.amber }}
      />
      <View class="gap-1">
        <Text style={{ fontFamily: "Songti SC", fontSize: 25, fontWeight: "600", color: COLORS.text, letterSpacing: 2 }}>
          拾光
        </Text>
        <Text style={{ fontSize: 9, letterSpacing: 3.5, color: COLORS.faint, fontWeight: "600" }}>AFTERGLOW</Text>
      </View>
    </View>
  );
}

export function Button(props: {
  label: string;
  onPress: () => void;
  tone?: "solid" | "ghost" | "line" | "quiet";
  disabled?: boolean;
  small?: boolean;
  accent?: string;
  testID?: string;
}) {
  const tone = props.tone ?? "solid";
  const accent = props.accent ?? COLORS.amber;
  const solid = tone === "solid";
  const line = tone === "line";
  return (
    <View
      testID={props.testID}
      role="button"
      onPress={props.disabled ? undefined : props.onPress}
      disabled={props.disabled}
      class="flex-row items-center justify-center gap-2 rounded-full transition-all active:scale-[0.98]"
      classList={{
        "bg-[#e0a45a]": solid,
        "border border-[#4a4032] bg-transparent": line,
        "bg-[#211d17]": tone === "ghost",
        "bg-transparent": tone === "quiet",
        "opacity-40": !!props.disabled,
      }}
      style={{
        paddingHorizontal: props.small ? 13 : 20,
        paddingVertical: props.small ? 8 : 11,
        cursor: props.disabled ? "default" : "pointer",
      }}
    >
      <Text
        style={{
          fontSize: props.small ? 12 : 13,
          fontWeight: "600",
          letterSpacing: 0.4,
          color: solid ? "#17130e" : (tone === "quiet" ? COLORS.muted : COLORS.text),
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

export function Chip(props: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  color?: string;
  count?: number;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      onPress={props.onPress}
      role={props.onPress ? "button" : undefined}
      class="flex-row items-center gap-2 rounded-full border transition-colors"
      style={{
        paddingHorizontal: 13,
        paddingVertical: 7,
        borderColor: props.active ? (props.color ?? COLORS.amber) : COLORS.line,
        backgroundColor: props.active ? (props.color ?? COLORS.amber) : "transparent",
        cursor: props.onPress ? "pointer" : "default",
      }}
    >
      <Text style={{
        fontSize: 12,
        fontWeight: "600",
        letterSpacing: 0.3,
        color: props.active ? "#15120e" : COLORS.muted,
      }}>
        {props.label}
      </Text>
      {props.count !== undefined ? (
        <Text style={{
          fontSize: 10,
          color: props.active ? "#3a2b18" : COLORS.faint,
        }}>
          {String(props.count).padStart(2, "0")}
        </Text>
      ) : null}
    </View>
  );
}

export function StatusPill(props: { status: string; type: string; small?: boolean }) {
  if (!props.status) return null;
  const color = statusColor(props.status);
  return (
    <View
      class="rounded-full"
      style={{
        paddingHorizontal: props.small ? 7 : 9,
        paddingVertical: props.small ? 3 : 4,
        backgroundColor: color + "22",
        borderWidth: 1,
        borderColor: color + "66",
      }}
    >
      <Text style={{ fontSize: props.small ? 9 : 10, color, fontWeight: "700", letterSpacing: 0.4 }}>
        {statusLabel(props.type, props.status)}
      </Text>
    </View>
  );
}

export function Stars(props: { value: number | null; size?: number; onPick?: (v: number) => void }) {
  const size = props.size ?? 12;
  const fillFor = (n: number) => Math.max(0, Math.min(1, (props.value ?? 0) - (n - 1)));
  return (
    <View class="flex-row items-center gap-1">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
        <View style={{ width: size, height: size, position: "relative" }}>
          <Text style={{ position: "absolute", left: 0, top: 0, width: size, height: size, textAlign: "center", fontSize: size, lineHeight: size, color: COLORS.starEmpty }}>
            ★
          </Text>
          {fillFor(n) > 0 ? (
            <View testID={`star-${n}-fill`} style={{ position: "absolute", left: 0, top: 0, width: `${fillFor(n) * 100}%`, height: size, overflow: "hidden" }}>
              <Text style={{ width: size, height: size, textAlign: "center", fontSize: size, lineHeight: size, color: COLORS.amber }}>
                ★
              </Text>
            </View>
          ) : null}
          {props.onPick ? (
            <View
              testID={`star-${n}-left`}
              style={{ position: "absolute", left: 0, top: 0, width: "50%", height: size, zIndex: 3 }}
              onPress={() => { const pick = props.onPick; if (pick) pick(n - 0.5); }}
              role="button"
            />
          ) : null}
          {props.onPick ? (
            <View
              testID={`star-${n}-right`}
              style={{ position: "absolute", left: "50%", top: 0, width: "50%", height: size, zIndex: 3 }}
              onPress={() => { const pick = props.onPick; if (pick) pick(n); }}
              role="button"
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function RatingLine(props: { work: Work; compact?: boolean; sources?: string[]; dense?: boolean }) {
  const work = props.work;
  const sources = props.sources || ["tmdb", "douban", "imdb"];
  const rows = sources.map((key) => {
    if (key === "tmdb" && work.tmdb_rating) return { key, label: "TMDB", value: work.tmdb_rating.toFixed(1), color: COLORS.sage };
    if (key === "douban" && work.douban_rating) return { key, label: "豆瓣", value: work.douban_rating.toFixed(1), color: COLORS.sage };
    if (key === "imdb" && work.imdb_rating) return { key, label: "IMDb", value: work.imdb_rating.toFixed(1), color: COLORS.amber };
    return null;
  }).filter(Boolean) as { key: string; label: string; value: string; color: string }[];
  // `dense` is the poster-grid mode: three sources need ~116px, but a 390px
  // viewport leaves the card 71px, so the row used to overlap the next card.
  // Collapse to the primary source and fold the rest into a "+N" suffix.
  const shown = props.dense ? rows.slice(0, 1) : rows;
  const hidden = rows.length - shown.length;
  return (
    <View class="flex-row items-center gap-2" style={{ flexWrap: "nowrap", minWidth: 0 }}>
      <Each of={shown} key={(row) => row.key}>
        {(row) => (
          <View class="flex-row items-center gap-1" style={{ flexShrink: 0 }}>
            <Text class="whitespace-nowrap" style={{ fontSize: 9, color: row().color, fontWeight: "700" }}>{row().label}</Text>
            <Text class="whitespace-nowrap" style={{ fontSize: props.compact ? 10 : 11, color: COLORS.text, fontWeight: "600" }}>{row().value}</Text>
          </View>
        )}
      </Each>
      {hidden > 0 ? (
        <Text class="whitespace-nowrap" style={{ fontSize: 9, color: COLORS.faint, flexShrink: 0 }}>+{hidden}</Text>
      ) : null}
    </View>
  );
}

export function Cover(props: { work: Work; ratio?: number; rounded?: number; showGrade?: boolean }) {
  const work = props.work;
  const color = mediaColor(work.media_type);
  return (
    <View
      class="relative overflow-hidden"
      style={{
        width: "100%",
        aspectRatio: props.ratio ?? 0.68,
        borderRadius: props.rounded ?? 16,
        backgroundColor: "#242019",
      }}
    >
      {work.cover_url ? (
        <Image
          src={asset(work.cover_url)}
          style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <View
          class="absolute inset-0 items-center justify-center"
          style={{
            backgroundImage: work.media_type === "music"
              ? "linear-gradient(145deg, #332840, #14110f)"
              : work.media_type === "book"
                ? "linear-gradient(145deg, #342a1c, #14110f)"
                : work.media_type === "tv"
                  ? "linear-gradient(145deg, #1f332d, #14110f)"
                  : "linear-gradient(145deg, #3a2619, #14110f)",
          }}
        >
          <Text style={{ fontFamily: "Songti SC", fontSize: 50, color: color + "aa" }}>
            {work.title.slice(0, 1)}
          </Text>
          <Text style={{ marginTop: 8, fontSize: 9, letterSpacing: 2, color: COLORS.faint }}>
            AFTERGLOW ARCHIVE
          </Text>
        </View>
      )}
      <View
        class="absolute inset-0"
        style={{ backgroundImage: "linear-gradient(to top, rgba(10,9,7,0.9) 0%, rgba(10,9,7,0.05) 55%, rgba(10,9,7,0.06) 100%)" }}
      />
      {work.entry ? (
        <View style={{ position: "absolute", left: 10, top: 10 }}>
          <StatusPill status={work.entry.status} type={work.media_type} small />
        </View>
      ) : null}
      {work.entry?.rating ? (
        <View
          style={{ position: "absolute", right: 10, bottom: 10, backgroundColor: "rgba(15,14,12,0.78)" }}
          class="flex-row items-center gap-1 rounded-full"
        >
          <View style={{ paddingHorizontal: 8, paddingVertical: 4 }} class="flex-row items-center gap-1">
            <Text style={{ fontSize: 10, color: COLORS.amber }}>★</Text>
            <Text style={{ fontSize: 11, color: COLORS.text, fontWeight: "700" }}>{work.entry.rating.toFixed(1)}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}


export function HoverSummary(props: { summary?: string; children: any; testID?: string; delay?: number; compact?: boolean }) {
  const show = signal(false);
  let timer: any = null;
  const enter = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => show.set(true), Math.max(200, props.delay ?? 1000));
  };
  const leave = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    show.set(false);
  };
  return (
    <View testID={props.testID} onMouseEnter={enter} onMouseLeave={leave} style={{ position: "relative" }}>
      {props.children}
      <If when={show()}>
        <View
          style={{
            position: "absolute", left: 0, bottom: 0, width: props.compact ? 170 : 280, padding: props.compact ? 8 : 12,
            backgroundColor: "rgba(15,14,12,0.94)", borderRadius: props.compact ? 9 : 12,
            borderWidth: 1, borderColor: "#4a3d2a",
            pointerEvents: "none",
          }}
        >
          <Text style={{ fontSize: 9, color: COLORS.amber, letterSpacing: props.compact ? 1 : 1.6, paddingBottom: props.compact ? 2 : 4 }}>PREVIEW · 简介</Text>
          <Text class={props.compact ? "line-clamp-4" : "line-clamp-6"} style={{ fontSize: props.compact ? 10 : 11, lineHeight: props.compact ? 15 : 18, color: "#d5c8b5" }}>
            {props.summary || "暂无简介"}
          </Text>
        </View>
      </If>
    </View>
  );
}

export function WorkCard(props: { work: Work; onOpen: (id: number) => void; sources?: string[]; hoverDelay?: number; compactHover?: boolean; denseRatings?: boolean }) {
  const title = props.work.title_zh || props.work.title;
  const summary = props.work.summary_zh || props.work.summary;
  return (
    <View
      onPress={() => props.onOpen(props.work.id)}
      role="button"
      class="gap-3 transition-all hover:-translate-y-1 active:scale-[0.99]"
      style={{ cursor: "pointer" }}
    >
      <HoverSummary testID={`hover-${props.work.id}`} summary={summary} delay={props.hoverDelay} compact={props.compactHover}>
        <Cover work={props.work} />
      </HoverSummary>
      <View class="gap-1 px-1">
        <Text
          class="line-clamp-2"
          style={{ fontFamily: "Songti SC", fontSize: 17, lineHeight: 23, color: COLORS.text, fontWeight: "600" }}
        >
          {title}
        </Text>
        <Text class="truncate" style={{ fontSize: 10, color: COLORS.faint, letterSpacing: 0.3 }}>
          {[props.work.year, props.work.creator].filter(Boolean).join("  ·  ")}
        </Text>
        <View class="flex-row items-center justify-between gap-1 pt-1" style={{ minWidth: 0 }}>
          <View style={{ flexShrink: 1, minWidth: 0, overflow: "hidden" }}>
            <RatingLine work={props.work} compact dense={props.denseRatings} sources={props.sources} />
          </View>
          <Text class="whitespace-nowrap" style={{ fontSize: 9, color: mediaColor(props.work.media_type), letterSpacing: 1, flexShrink: 0 }}>
            {mediaLabel(props.work.media_type)}
          </Text>
        </View>
      </View>
    </View>
  );
}

export function Eyebrow(props: { children: string; color?: string }) {
  return (
    <Text style={{ fontSize: 9, letterSpacing: 3.4, color: props.color ?? COLORS.faint, fontWeight: "600" }}>
      {props.children}
    </Text>
  );
}

export function SectionTitle(props: { index: string; title: string; description?: string; right?: any }) {
  return (
    <View class="flex-row items-end justify-between gap-6">
      <View class="gap-2 flex-1">
        <Eyebrow>{props.index}</Eyebrow>
        <Text style={{ fontFamily: "Songti SC", fontSize: 34, lineHeight: 42, color: COLORS.text, fontWeight: "600" }}>
          {props.title}
        </Text>
        {props.description ? (
          <Text style={{ fontSize: 12, lineHeight: 20, color: COLORS.muted, maxWidth: 560 }}>
            {props.description}
          </Text>
        ) : null}
      </View>
      {props.right}
    </View>
  );
}

export function Divider() {
  return <View style={{ height: 1, width: "100%", backgroundColor: COLORS.line }} />;
}

export function EmptyState(props: { title: string; hint: string; action?: any }) {
  return (
    <View class="items-center justify-center gap-4 rounded-[24px] border border-dashed border-[#3b3328] px-8 py-16">
      <Text style={{ fontFamily: "Songti SC", fontSize: 24, color: COLORS.text }}>{props.title}</Text>
      <Text style={{ fontSize: 12, color: COLORS.muted, textAlign: "center", maxWidth: 420, lineHeight: 20 }}>{props.hint}</Text>
      {props.action}
    </View>
  );
}

export function ProgressBar(props: { value: number; color?: string; height?: number }) {
  return (
    <View
      class="w-full overflow-hidden rounded-full"
      style={{ height: props.height ?? 4, backgroundColor: COLORS.line }}
    >
      <View
        class="rounded-full"
        style={{ height: props.height ?? 4, width: `${Math.max(0, Math.min(100, props.value))}%`, backgroundColor: props.color ?? COLORS.amber }}
      />
    </View>
  );
}

/**
 * A text block that reserves a fixed height and can expand in place.
 *
 * Synopsis, reason and note fields differ by several lines between records, so
 * letting them size naturally made everything below them jump as you moved from
 * one work to the next. This clamps the collapsed state to `lines` lines and
 * reveals the rest only when the reader asks for it.
 *
 * An earlier version revealed the full text in a hover bubble. That failed:
 * the bubble was 710x120 while the text needed 383px, so it still clipped, and
 * a hover bubble cannot be read on touch at all. Expanding in place has no
 * such limit — the card grows and nothing is hidden.
 */
export function ClampedText(props: {
  text: string;
  lines?: number;
  fontSize?: number;
  lineHeight?: number;
  color?: string;
  fontFamily?: string;
  /** Shown on the expand control, e.g. "简介". Defaults to "全文". */
  label?: string;
  /** Hide the toggle for blocks that must never grow (e.g. sidebar). */
  static?: boolean;
  /** The rendered width of the text box, used to estimate how many characters
   *  fit per line. Callers in narrow cards must pass their real width, or long
   *  text is judged to fit and gets clipped with no way to expand. */
  width?: number;
  testID?: string;
}) {
  const open = signal(false);
  const lines = props.lines ?? 4;
  const fontSize = props.fontSize ?? 12;
  const lineHeight = props.lineHeight ?? Math.round(fontSize * 1.7);
  const color = props.color ?? COLORS.muted;
  const text = props.text || "";

  // Chars per line at this font size. Chinese glyphs are about one font-size
  // wide, so width / fontSize is close enough to decide whether the collapsed
  // height can hold the text.
  const width = props.width ?? 710;
  const perLine = Math.max(8, Math.floor(width / fontSize));
  const collapsedH = lines * lineHeight;
  const overflows = text.length > lines * perLine;
  const collapsible = overflows && !props.static;
  // nsh keeps whatever height it was last given, so the expanded state needs a
  // real number too — `undefined` would leave the box collapsed.
  const expandedH = Math.max(collapsedH, Math.ceil(text.length / perLine) * lineHeight + lineHeight);

  return (
    <View testID={props.testID} style={{ position: "relative" }}>
      <View
        style={{
          height: open() ? expandedH : collapsedH,
          overflow: open() ? "visible" : "hidden",
        }}
      >
        <Text style={{ fontFamily: props.fontFamily, fontSize, lineHeight, color }}>{text}</Text>
      </View>

      {collapsible ? (
        <View
          onPress={() => open.set(!open())}
          role="button"
          class="flex-row items-center justify-end pt-1"
          style={{ cursor: "pointer" }}
        >
          <Text style={{ fontSize: 10, color: COLORS.amber, letterSpacing: 0.6 }}>
            {open() ? "收起 ↑" : `展开${props.label && props.label !== "全文" ? props.label : "全文"} ↓`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
