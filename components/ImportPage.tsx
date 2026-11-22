import { Text, View, openUrl, signal } from "nsh";
import { Input } from "nsh/base";
import { COLORS, Button, Eyebrow, SectionTitle, Divider } from "./ui";
import type { AuthStatus, ImportResult, Settings, SyncResult } from "../lib/types";
import { SyncPanel } from "./SyncPanel";

const TYPES = [
  { key: "movie", label: "电影", note: "Movie" },
  { key: "tv", label: "剧集", note: "TV" },
  { key: "book", label: "图书", note: "Book" },
];

export function ImportPage(props: {
  auth: AuthStatus;
  settings: Settings;
  lightpanda: boolean;
  onLogin: (cookie: string, userId: string) => Promise<any>;
  onLogout: () => Promise<any>;
  onImport: (userId: string, types: string[]) => Promise<ImportResult>;
  syncing: boolean;
  syncResult: SyncResult | null;
  onSync: () => void;
  onResolve: (workId: number, choice: string) => Promise<any>;
}) {
  const cookie = signal("");
  const userId = signal(props.settings.douban_user_id || props.auth.user_id || "");
  const selected = signal<string[]>(["movie", "tv", "music", "book"]);
  const busy = signal(false);
  const importing = signal(false);
  const message = signal("");
  const error = signal("");
  const result = signal<ImportResult | null>(null);

  const toggle = (key: string) => {
    const cur = selected();
    selected.set(cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key]);
  };

  const login = async () => {
    if (!cookie().trim()) {
      error.set("请先粘贴豆瓣 Cookie 或 token");
      return;
    }
    busy.set(true);
    message.set("");
    error.set("");
    try {
      await props.onLogin(cookie().trim(), userId().trim());
      message.set("豆瓣凭证已验证并保存。现在可以读取你的收藏了。");
      cookie.set("");
    } catch (e: any) {
      error.set(e?.message || "验证失败");
    } finally {
      busy.set(false);
    }
  };

  const logout = async () => {
    busy.set(true);
    try {
      await props.onLogout();
      message.set("已清除本地豆瓣凭证。");
    } finally {
      busy.set(false);
    }
  };

  const runImport = async () => {
    if (!userId().trim()) {
      error.set("请填写豆瓣用户 ID，或先登录以自动识别");
      return;
    }
    if (!selected().length) {
      error.set("至少选择一种媒介");
      return;
    }
    importing.set(true);
    error.set("");
    message.set("");
    try {
      const res = await props.onImport(userId().trim(), selected());
      result.set(res);
      message.set(res.message || "导入完成");
    } catch (e: any) {
      error.set(e?.message || "导入失败");
    } finally {
      importing.set(false);
    }
  };

  return (
    <View class="flex-1 gap-8 p-6 md:p-9">
      <SectionTitle
        index="CONNECT DOUBAN · 04"
        title="把你的豆瓣，搬进自己的房间。"
        description="豆瓣没有面向个人的公开 Token。这里使用你浏览器里已登录的 Cookie 作为凭证，或直接填写用户 ID 读取公开收藏。凭证只保存在本机。"
      />

      <View class="flex-col xl:flex-row gap-6 items-start">
        <View class="w-full xl:w-[520px] gap-5 rounded-[24px] border border-[#3a3125] p-6" style={{ backgroundColor: "#17140f" }}>
          <View class="flex-row items-center justify-between">
            <View class="gap-1">
              <Eyebrow color={props.auth.logged_in ? COLORS.sage : COLORS.amber}>DOUBAN SESSION</Eyebrow>
              <Text style={{ fontFamily: "Songti SC", fontSize: 23, color: COLORS.text }}>
                {props.auth.logged_in ? "豆瓣已连接" : "登录 / 填写 Token"}
              </Text>
            </View>
            <View class="rounded-full px-2.5 py-1" style={{ backgroundColor: props.auth.logged_in ? "#1d2a24" : "#2a2115" }}>
              <Text style={{ fontSize: 9, color: props.auth.logged_in ? COLORS.sage : COLORS.amber }}>
                {props.auth.logged_in ? "CONNECTED" : "NOT CONNECTED"}
              </Text>
            </View>
          </View>

          {props.auth.logged_in ? (
            <View class="gap-4">
              <View class="gap-1 rounded-[14px] p-4" style={{ backgroundColor: "#11100d" }}>
                <Text style={{ fontSize: 10, color: COLORS.faint }}>当前账户</Text>
                <Text style={{ fontSize: 16, color: COLORS.text }}>{props.auth.user_name || "豆瓣用户"}</Text>
                <Text style={{ fontSize: 9, color: COLORS.faint }}>ID {props.auth.user_id || "未知"} · {props.auth.masked}</Text>
              </View>
              <View class="flex-row flex-wrap items-center gap-2">
                <Button label="重新连接" tone="line" small onPress={() => logout()} disabled={busy()} />
                <Button label="打开豆瓣" tone="ghost" small onPress={() => openUrl("https://www.douban.com/mine/")} />
              </View>
              <Text style={{ fontSize: 9, color: COLORS.faint, lineHeight: 17 }}>
                Cookie 以 0600 权限保存在 <Text style={{ color: COLORS.muted }}>.secrets/douban.json</Text>，不会进入 Git，也不会被发送到本机以外的服务。
              </Text>
            </View>
          ) : (
            <View class="gap-4">
              <View class="gap-2">
                <Text style={{ fontSize: 10, color: COLORS.muted }}>豆瓣 Cookie / Token</Text>
                <Input
                  value={cookie()}
                  onChange={({ value }) => cookie.set(value)}
                  multiline
                  placeholder={"bid=...; dbcl2=...; ck=...;"}
                  style={{
                    minHeight: 92,
                    borderWidth: 1,
                    borderColor: COLORS.line,
                    borderRadius: 14,
                    padding: 12,
                    color: COLORS.text,
                    fontSize: 11,
                    lineHeight: 18,
                    backgroundColor: "#11100d",
                  }}
                />
              </View>
              <View class="gap-2">
                <Text style={{ fontSize: 10, color: COLORS.muted }}>豆瓣用户 ID（可选，用于自动填充）</Text>
                <Input
                  value={userId()}
                  onChange={({ value }) => userId.set(value)}
                  placeholder="例如 123456789"
                  style={{
                    borderWidth: 1,
                    borderColor: COLORS.line,
                    borderRadius: 12,
                    padding: 11,
                    color: COLORS.text,
                    fontSize: 12,
                    backgroundColor: "#11100d",
                  }}
                />
              </View>
              <View class="flex-row flex-wrap items-center gap-2">
                <Button label={busy() ? "验证中…" : "验证并保存"} onPress={login} disabled={busy()} />
                <Button label="打开豆瓣登录页" tone="line" small onPress={() => openUrl("https://accounts.douban.com/passport/login")} />
              </View>
              {message() ? <Text style={{ fontSize: 10, color: COLORS.sage }}>{message()}</Text> : null}
              {error() ? <Text style={{ fontSize: 10, color: COLORS.clay }}>{error()}</Text> : null}
            </View>
          )}

          <Divider />
          <View class="gap-2">
            <Eyebrow>HOW TO GET THE COOKIE</Eyebrow>
            <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>
              1. 在浏览器里登录豆瓣。{"\n"}
              2. 打开开发者工具 → Application / 存储 → Cookies → https://www.douban.com。{"\n"}
              3. 复制 <Text style={{ color: COLORS.text }}>dbcl2</Text>、<Text style={{ color: COLORS.text }}>ck</Text> 等整段 Cookie，粘贴到上面。
            </Text>
            <Text style={{ fontSize: 9, lineHeight: 16, color: COLORS.faint }}>
              出于安全考虑，本应用不接收豆瓣密码，也不在服务端保存密码。Cookie 过期后重新复制即可。
            </Text>
          </View>
        </View>

        <View class="flex-1 gap-5 min-w-0">
          <View class="gap-5 rounded-[24px] border border-[#3a3125] p-6" style={{ backgroundColor: "#17140f" }}>
            <View class="flex-row items-center justify-between">
              <View class="gap-1">
                <Eyebrow color={COLORS.sage}>IMPORT FROM DOUBAN</Eyebrow>
                <Text style={{ fontFamily: "Songti SC", fontSize: 23, color: COLORS.text }}>导入我的收藏</Text>
              </View>
              <Text style={{ fontSize: 9, color: COLORS.faint }}>已完成 / 想看 / 进行中</Text>
            </View>

            <View class="gap-2">
              <Text style={{ fontSize: 10, color: COLORS.muted }}>豆瓣用户 ID</Text>
              <Input
                value={userId()}
                onChange={({ value }) => userId.set(value)}
                placeholder="你的豆瓣数字 ID 或个性域名"
                style={{
                  borderWidth: 1,
                  borderColor: COLORS.line,
                  borderRadius: 12,
                  padding: 11,
                  color: COLORS.text,
                  fontSize: 12,
                  backgroundColor: "#11100d",
                }}
              />
            </View>

            <View class="gap-2">
              <Text style={{ fontSize: 10, color: COLORS.muted }}>要导入的媒介</Text>
              <View class="flex-row flex-wrap gap-2">
                {TYPES.map((t) => {
                  const on = selected().includes(t.key);
                  return (
                    <View
                      onPress={() => toggle(t.key)}
                      role="button"
                      class="flex-row items-center gap-2 rounded-full border px-3 py-2"
                      style={{
                        borderColor: on ? COLORS.amber : COLORS.line,
                        backgroundColor: on ? "#2a2115" : "transparent",
                      }}
                    >
                      <View style={{ width: 5, height: 5, borderRadius: 5, backgroundColor: on ? COLORS.amber : COLORS.faint }} />
                      <Text style={{ fontSize: 10, color: on ? COLORS.text : COLORS.muted }}>{t.label}</Text>
                      <Text style={{ fontSize: 8, color: COLORS.faint }}>{t.note}</Text>
                    </View>
                  );
                })}
              </View>
            </View>

            <View class="flex-row flex-wrap items-center gap-3">
              <Button label={importing() ? "正在读取豆瓣…" : "开始导入"} onPress={runImport} disabled={importing()} />
              <Text style={{ fontSize: 9, color: COLORS.faint, flex: 1 }}>
                每类最多读取 300 条（按页拉取）；可重复导入，已存在的作品会更新评分与评论。
              </Text>
            </View>
            {message() ? <Text style={{ fontSize: 10, color: COLORS.sage }}>{message()}</Text> : null}
            {error() ? <Text style={{ fontSize: 10, color: COLORS.clay }}>{error()}</Text> : null}
            {result() ? (
              <View class="flex-row flex-wrap gap-3 rounded-[14px] p-4" style={{ backgroundColor: "#11100d" }}>
                <ResultStat label="新增" value={result()!.imported} color={COLORS.sage} />
                <ResultStat label="更新" value={result()!.updated} color={COLORS.amber} />
                <ResultStat label="跳过" value={result()!.skipped} color={COLORS.muted} />
                <ResultStat label="失败" value={result()!.failed} color={COLORS.clay} />
              </View>
            ) : null}
          </View>

          <If when={props.auth.logged_in}>
            <SyncPanel syncing={props.syncing} result={props.syncResult} onSync={props.onSync} onResolve={props.onResolve} />
          </If>

          <View class="rounded-[20px] border border-[#2e281f] p-5 gap-3" style={{ backgroundColor: "#16130f" }}>
            <Eyebrow color={COLORS.amber}>DATA PIPELINE</Eyebrow>
            <View class="flex-row flex-wrap gap-2">
              <PipelineChip label="豆瓣 rexxar API" on />
              <PipelineChip label="豆瓣 HTML 兜底" on />
              <PipelineChip label="IMDb GraphQL" on />
              <PipelineChip label="Lightpanda 无头补全" on={props.lightpanda} />
            </View>
            <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>
              作品元数据来自豆瓣公开页面；影视评分用 IMDb GraphQL 补充，遇到接口限制时回退到 Lightpanda（非 Chromium 无头浏览器）读取页面 JSON-LD。
              所有请求由本机后端发出，前端只和 127.0.0.1 通信。
            </Text>
          </View>

          <View class="rounded-[20px] border border-[#2e281f] p-5 gap-2" style={{ backgroundColor: "#16130f" }}>
            <Eyebrow color={COLORS.sage}>PRIVACY</Eyebrow>
            <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>
              这是单人本地知识库：没有账号体系、没有云同步、没有第三方统计。豆瓣 Cookie 只用于你发起的请求；数据库与封面缓存在 <Text style={{ color: COLORS.text }}>afterglow/data/</Text>。
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function ResultStat(props: { label: string; value: number; color: string }) {
  return (
    <View class="gap-1" style={{ minWidth: 64 }}>
      <Text style={{ fontSize: 9, color: COLORS.faint }}>{props.label}</Text>
      <Text style={{ fontFamily: "Iowan Old Style", fontSize: 24, color: props.color }}>{props.value}</Text>
    </View>
  );
}

function PipelineChip(props: { label: string; on: boolean }) {
  return (
    <View class="flex-row items-center gap-1.5 rounded-full border px-2.5 py-1" style={{ borderColor: props.on ? "#3f4d43" : "#3a3125" }}>
      <View style={{ width: 4, height: 4, borderRadius: 4, backgroundColor: props.on ? COLORS.sage : COLORS.faint }} />
      <Text style={{ fontSize: 9, color: props.on ? COLORS.sage : COLORS.faint }}>{props.label}</Text>
    </View>
  );
}
