import { Text, View } from "nsh";
import { Input } from "nsh/base";
import { COLORS, BrandMark, Button, Eyebrow } from "./ui";
import type { Persona, Stats, View as AppView } from "../lib/types";

const NAV: { view: AppView; index: string; label: string; english: string }[] = [
  { view: "library", index: "01", label: "图书馆", english: "LIBRARY" },
  { view: "series", index: "02", label: "系列", english: "SERIES" },
  { view: "discover", index: "03", label: "发现", english: "DISCOVER" },
  { view: "import", index: "04", label: "豆瓣导入", english: "IMPORT" },
  { view: "settings", index: "05", label: "设置", english: "SETTINGS" },
];

function navLabel(view: AppView, label: string, connected: boolean): string {
  return view === "import" && connected ? "豆瓣已连接" : label;
}

function navEnglish(view: AppView, english: string, connected: boolean): string {
  return view === "import" && connected ? "CONNECTED" : english;
}

export function Sidebar(props: {
  view: AppView;
  onNavigate: (v: AppView) => void;
  profile: Persona;
  stats: Stats;
  displayName: string;
  connected: boolean;
}) {
  return (
    <View
      class="hidden md:flex flex-col"
      style={{
        width: 238,
        flexShrink: 0,
        borderRightWidth: 1,
        borderRightColor: COLORS.line,
        backgroundColor: "#12100d",
        paddingHorizontal: 24,
        paddingTop: 30,
        paddingBottom: 24,
        justifyContent: "space-between",
      }}
    >
      <View class="gap-10">
        <View onPress={() => props.onNavigate("library")} role="button" class="gap-3">
          <BrandMark />
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 0.4 }}>{props.displayName} 的暗房</Text>
        </View>
        <View class="gap-2">
          <Eyebrow>YOUR PRIVATE ARCHIVE</Eyebrow>
          <View class="gap-1 pt-2">
            {NAV.map((item) => {
              const active = props.view === item.view || (props.view === "detail" && item.view === "library") || (props.view === "rec" && item.view === "discover");
              return (
                <View
                  onPress={() => props.onNavigate(item.view)}
                  role="button"
                  class="flex-row items-center gap-3 rounded-[12px] transition-colors"
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 11,
                    backgroundColor: active ? COLORS.text : "transparent",
                  }}
                >
                  <Text style={{ fontSize: 9, color: active ? "#68563c" : COLORS.faint, letterSpacing: 1 }}>
                    {item.index}
                  </Text>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: active ? "#19150f" : COLORS.muted, flex: 1 }}>
                    {navLabel(item.view, item.label, props.connected)}
                  </Text>
                  {item.view === "import" && props.connected && !active ? (
                    <View style={{ width: 5, height: 5, borderRadius: 5, backgroundColor: COLORS.sage }} />
                  ) : null}
                  <Text style={{ fontSize: 7, letterSpacing: 1.2, color: item.view === "import" && props.connected ? (active ? "#5d6b5e" : COLORS.sage) : (active ? "#8c785d" : "#4d463c") }}>
                    {navEnglish(item.view, item.english, props.connected)}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>

      <View class="gap-5">
        <View
          onPress={() => props.onNavigate("discover")}
          role="button"
          class="gap-3 rounded-[18px] border border-[#3a3125] p-4 active:opacity-80"
          style={{ backgroundColor: "#191611" }}
        >
          <View class="flex-row items-center justify-between">
            <Eyebrow color={COLORS.amber}>TASTE PERSONA</Eyebrow>
            <Text style={{ fontSize: 9, color: COLORS.faint }}>{props.profile.code}</Text>
          </View>
          <Text style={{ fontFamily: "Songti SC", fontSize: 21, color: COLORS.text }}>{props.profile.name}</Text>
          <Text class="line-clamp-2" style={{ fontSize: 10, lineHeight: 17, color: COLORS.faint }}>
            {props.profile.epithet || props.profile.meaning}
          </Text>
          <View class="flex-row items-center justify-between pt-1">
            <Text style={{ fontSize: 9, color: COLORS.muted }}>{props.stats.total} 件藏品</Text>
            <Text style={{ fontSize: 13, color: COLORS.amber }}>→</Text>
          </View>
        </View>
        <View class="flex-row items-center justify-between px-1">
          <Text style={{ fontSize: 8, color: "#4e463a", letterSpacing: 1 }}>LOCAL · SQLITE</Text>
          <Text style={{ fontSize: 8, color: "#4e463a" }}>v1.0</Text>
        </View>
      </View>
    </View>
  );
}

export function MobileNav(props: { view: AppView; onNavigate: (v: AppView) => void; connected: boolean }) {
  return (
    <View class="flex md:hidden flex-row items-center justify-around" style={{ height: 58, flexShrink: 0, borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: "#12100d" }}>
      {NAV.map((item) => {
        const active = props.view === item.view || (props.view === "detail" && item.view === "library") || (props.view === "rec" && item.view === "discover");
        return (
          <View onPress={() => props.onNavigate(item.view)} role="button" class="items-center gap-1 px-2 py-1">
            <Text style={{ fontSize: 8, color: active ? COLORS.amber : "#5d5346" }}>{item.index}</Text>
            <Text style={{ fontSize: 9, color: active ? COLORS.text : COLORS.faint }}>{navLabel(item.view, item.label, props.connected)}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function TopBar(props: {
  view: AppView;
  query: string;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onClear: () => void;
  onImport: () => void;
  onHome: () => void;
  connected: boolean;
}) {
  const baseLabel = ({ library: "图书馆", series: "系列", discover: "发现", import: "豆瓣导入", settings: "设置" } as Record<string, string>)[props.view] || "图书馆";
  const label = props.view === "detail" ? "作品档案" : props.view === "rec" ? "策展详情" :
    (props.view === "import" && props.connected ? "豆瓣已连接" : baseLabel);
  return (
    <View
      class="flex-row items-center justify-between"
      style={{
        height: 68,
        flexShrink: 0,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.line,
        paddingHorizontal: 30,
      }}
    >
      <View class="flex-row items-center gap-3 md:hidden" onPress={props.onHome} role="button">
        <View style={{ width: 20, height: 20, borderRadius: 20, backgroundColor: COLORS.amber }} />
        <Text style={{ fontFamily: "Songti SC", fontSize: 18, color: COLORS.text }}>拾光</Text>
      </View>
      <View class="hidden md:flex flex-row items-center gap-3">
        <Text style={{ fontSize: 9, letterSpacing: 2.5, color: COLORS.faint }}>拾光 /</Text>
        <Text style={{ fontSize: 11, color: COLORS.muted }}>{label}</Text>
      </View>
      <View class="flex-row items-center gap-2">
        <View
          class="flex-row items-center gap-2 rounded-full border border-[#3a3227]"
          style={{ paddingLeft: 13, paddingRight: 9, paddingVertical: 5, minWidth: 244, backgroundColor: "#12100d" }}
        >
          <View testID="top-search-open" onPress={props.onSearch} role="button" class="px-1 py-1">
            <Text style={{ fontSize: 14, color: props.query ? COLORS.amber : COLORS.faint }}>⌕</Text>
          </View>
          <Input
            testID="top-search"
            value={props.query}
            onChange={({ value }) => props.onQueryChange(value)}
            onSubmit={() => props.onSearch()}
            returnKeyType="search"
            placeholder="搜索豆瓣作品"
            style={{
              flex: 1,
              borderWidth: 0,
              backgroundColor: "transparent",
              color: COLORS.text,
              fontSize: 11,
              padding: 0,
              height: 22,
            }}
          />
          {props.query ? (
            <View testID="top-search-clear" onPress={props.onClear} role="button" class="px-1.5 py-1">
              <Text style={{ fontSize: 14, color: COLORS.muted }}>×</Text>
            </View>
          ) : (
            <Text style={{ fontSize: 8, color: "#5d5346", letterSpacing: 0.5 }}>↵</Text>
          )}
        </View>
        <Button label={props.connected ? "✓ 豆瓣已连接" : "＋ 豆瓣导入"} small tone="line" onPress={props.onImport} />
      </View>
    </View>
  );
}
