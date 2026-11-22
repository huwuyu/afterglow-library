import { Text, View } from "nsh";
import { COLORS, BrandMark, Button, Eyebrow } from "./ui";
import type { Persona, Stats, View as AppView } from "../lib/types";

const NAV: { view: AppView; index: string; label: string; english: string }[] = [
  { view: "library", index: "01", label: "图书馆", english: "LIBRARY" },
  { view: "series", index: "02", label: "系列", english: "SERIES" },
  { view: "discover", index: "03", label: "发现", english: "DISCOVER" },
  { view: "settings", index: "04", label: "设置", english: "SETTINGS" },
];

export function Sidebar(props: {
  view: AppView;
  onNavigate: (v: AppView) => void;
  profile: Persona;
  stats: Stats;
  displayName: string;
  contentLanguage: string;
  onToggleLanguage: () => void;
}) {
  const en = props.contentLanguage === "en";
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
          <Text style={{ fontSize: 9, color: COLORS.faint, letterSpacing: 0.4 }}>{props.displayName}{en ? "'s darkroom" : " 的暗房"}</Text>
        </View>
        <View class="gap-2">
          <Eyebrow>YOUR PRIVATE ARCHIVE</Eyebrow>
          <View class="gap-1 pt-2">
            {NAV.map((item) => {
              const active = props.view === item.view || (props.view === "detail" && item.view === "library") || (props.view === "person" && item.view === "library") || (props.view === "external" && item.view === "library") || (props.view === "rec" && item.view === "discover") || (props.view === "import" && item.view === "settings");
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
                    {en ? item.english : item.label}
                  </Text>
                  <Text style={{ fontSize: 7, letterSpacing: 1.2, color: active ? "#8c785d" : "#4d463c" }}>
                    {en ? item.label : item.english}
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
            <Text style={{ fontSize: 9, color: COLORS.muted }}>{props.stats.total} {en ? "items" : "件藏品"}</Text>
            <Text style={{ fontSize: 13, color: COLORS.amber }}>→</Text>
          </View>
        </View>
        <View class="gap-2 px-1">
          <Eyebrow>{en ? "LANGUAGE" : "LANGUAGE · 语言"}</Eyebrow>
          <View class="flex-row rounded-full border border-[#3a3125] p-1" style={{ backgroundColor: "#11100d" }}>
            <View testID="lang-zh" onPress={() => props.contentLanguage !== "zh" && props.onToggleLanguage()} role="button" class="flex-1 items-center rounded-full py-1.5" style={{ backgroundColor: props.contentLanguage === "zh" ? COLORS.amber : "transparent" }}>
              <Text style={{ fontSize: 9, color: props.contentLanguage === "zh" ? "#17130e" : COLORS.muted }}>中文</Text>
            </View>
            <View testID="lang-en" onPress={() => props.contentLanguage !== "en" && props.onToggleLanguage()} role="button" class="flex-1 items-center rounded-full py-1.5" style={{ backgroundColor: props.contentLanguage === "en" ? COLORS.amber : "transparent" }}>
              <Text style={{ fontSize: 9, color: props.contentLanguage === "en" ? "#17130e" : COLORS.muted }}>EN</Text>
            </View>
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

export function MobileNav(props: { view: AppView; onNavigate: (v: AppView) => void }) {
  return (
    <View class="flex md:hidden flex-row items-center justify-around" style={{ height: 58, flexShrink: 0, borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: "#12100d" }}>
      {NAV.map((item) => {
        const active = props.view === item.view || (props.view === "detail" && item.view === "library") || (props.view === "person" && item.view === "library") || (props.view === "external" && item.view === "library") || (props.view === "rec" && item.view === "discover") || (props.view === "import" && item.view === "settings");
        return (
          <View onPress={() => props.onNavigate(item.view)} role="button" class="items-center gap-1 px-2 py-1">
            <Text style={{ fontSize: 8, color: active ? COLORS.amber : "#5d5346" }}>{item.index}</Text>
            <Text style={{ fontSize: 9, color: active ? COLORS.text : COLORS.faint }}>{item.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function FloatingSearch(props: { onSearch: () => void }) {
  return (
    <View
      testID="top-search-open"
      onPress={props.onSearch}
      role="button"
      class="flex-row items-center gap-2 rounded-full active:scale-95"
      style={{
        position: "absolute", right: 24, top: "50%", transform: "translateY(-50%)",
        zIndex: 45, paddingLeft: 15, paddingRight: 16, paddingVertical: 11,
        backgroundColor: "#17140f", borderWidth: 1, borderColor: "#4a3d2a",
        boxShadow: "0 10px 30px rgba(0,0,0,0.35)",
      }}
    >
      <Text style={{ fontSize: 18, color: COLORS.amber }}>⌕</Text>
      <Text style={{ fontSize: 10, color: COLORS.muted, letterSpacing: 1 }}>搜索</Text>
    </View>
  );
}
