import { Text, View, signal } from "nsh";
import type { SyncConflict, SyncRemoved, SyncResult } from "../lib/types";
import { statusLabel } from "../lib/api";
import { Button, COLORS, Divider, Eyebrow } from "./ui";

export function SyncPanel(props: {
  syncing: boolean;
  result: SyncResult | null;
  onSync: () => void;
  onResolve: (workId: number, choice: string) => Promise<any>;
}) {
  const resolving = signal<number | null>(null);
  const resolve = async (workId: number, choice: string) => {
    resolving.set(workId);
    try {
      await props.onResolve(workId, choice);
    } finally {
      resolving.set(null);
    }
  };
  return (
    <View class="gap-4 rounded-[22px] border border-[#3a3125] p-5" style={{ backgroundColor: "#17140f" }}>
      <View class="flex-row flex-wrap items-center justify-between gap-3">
        <View class="gap-1">
          <Eyebrow color={COLORS.sage}>DOUBAN SYNC</Eyebrow>
          <Text style={{ fontFamily: "Songti SC", fontSize: 22, color: COLORS.text }}>和豆瓣对一次账</Text>
          <Text style={{ fontSize: 9, color: COLORS.faint }}>新标记的作品自动加入；两边都改过且不一致时，由你决定。</Text>
          <Text style={{ fontSize: 9, color: COLORS.faint }}>分页读取收藏列表，通常 10–15 秒；只有差异会写回，不会逐条请求。</Text>
        </View>
        <Button label={props.syncing ? "同步中…" : "立即同步"} tone="line" small onPress={props.onSync} disabled={props.syncing} />
      </View>

      {props.result ? (
        <View class="gap-3">
          <View class="flex-row flex-wrap gap-2">
            <SyncStat label="新增" value={props.result.added} color={COLORS.sage} />
            <SyncStat label="采纳豆瓣" value={props.result.pulled} color={COLORS.blue} />
            <SyncStat label="推送本地" value={props.result.pushed} color={COLORS.amber} />
            <SyncStat label="未变" value={props.result.unchanged} color={COLORS.muted} />
            <SyncStat label="冲突" value={props.result.conflicts.length} color={COLORS.clay} />
            <SyncStat label="豆瓣删除" value={(props.result.removed || []).length} color={COLORS.blue} />
          </View>
          {props.result.complete === false ? (
            <Text style={{ fontSize: 9, color: COLORS.clay }}>这次只读到部分豆瓣收藏，已跳过删除检测，下次同步再判断。</Text>
          ) : null}
          {props.result.errors?.length ? (
            <Text style={{ fontSize: 9, color: COLORS.clay }}>部分请求失败：{props.result.errors.slice(0, 2).join("；")}</Text>
          ) : null}
          {props.result.pending?.length ? (
            <View class="gap-1 rounded-[12px] p-3" style={{ backgroundColor: "#241b12" }}>
              <Text style={{ fontSize: 9, color: COLORS.amber }}>{props.result.pending.length} 条本地修改暂未推送成功</Text>
              {props.result.pending.slice(0, 3).map((p) => (
                <Text style={{ fontSize: 9, color: COLORS.faint }}>· {p.title}：{p.message}</Text>
              ))}
            </View>
          ) : null}

          {(props.result.removed || []).length ? (
            <View class="gap-3 pt-1">
              <Divider />
              <View class="gap-1">
                <Text style={{ fontSize: 9, letterSpacing: 1.4, color: COLORS.faint }}>MISSING ON DOUBAN · 豆瓣上找不到</Text>
                <Text style={{ fontSize: 9, lineHeight: 16, color: COLORS.muted }}>这些条目本地还有，但已经在豆瓣删除或被标成「抛弃」。保留本地会重新推回豆瓣。</Text>
              </View>
              <Each of={props.result.removed || []} key={(r: SyncRemoved) => `removed-${r.work_id}`}>
                {(r) => (
                  <View class="gap-3 rounded-[14px] border border-[#4a3b2a] p-3" style={{ backgroundColor: "#1d1812" }}>
                    <View class="flex-row items-center justify-between gap-2">
                      <View class="gap-0.5">
                        <Text style={{ fontSize: 12, color: COLORS.text }}>{r().title}</Text>
                        <Text style={{ fontSize: 9, color: COLORS.faint }}>
                          {r().media_type === "book" ? "图书" : r().media_type === "tv" ? "剧集" : "电影"} · 本地为{statusLabel(r().media_type, r().local.status)}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 9, color: COLORS.blue }}>MISSING</Text>
                    </View>
                    <View class="flex-row flex-wrap items-center gap-2">
                      <Button label="保留本地并推回豆瓣" small tone="line" onPress={() => resolve(r().work_id, "restore")} disabled={resolving() === r().work_id} />
                      <Button label="从本地移除" small tone="ghost" onPress={() => resolve(r().work_id, "remove")} disabled={resolving() === r().work_id} />
                    </View>
                  </View>
                )}
              </Each>
            </View>
          ) : null}

          {props.result.conflicts.length ? (
            <View class="gap-3 pt-1">
              <Divider />
              <Text style={{ fontSize: 9, letterSpacing: 1.4, color: COLORS.faint }}>CONFLICTS · 选一个版本继续</Text>
              <Each of={props.result.conflicts} key={(c: SyncConflict) => c.work_id}>
                {(c) => <ConflictCard conflict={c()} resolving={resolving()} onResolve={resolve} />}
              </Each>
            </View>
          ) : (
            <Text style={{ fontSize: 9, color: COLORS.sage }}>没有冲突。新增、远端更新和删除都已经对过账。</Text>
          )}
        </View>
      ) : (
        <Text style={{ fontSize: 10, lineHeight: 18, color: COLORS.muted }}>
          点击「立即同步」后：豆瓣新增的作品直接加入本地；只有豆瓣改动的条目自动采纳；只有本地改动的条目推送回豆瓣；两边都改且不一致的条目会出现在这里；豆瓣上已经删掉的作品也会列出来，由你决定保留还是移除。
        </Text>
      )}
    </View>
  );
}

function SyncStat(props: { label: string; value: number; color: string }) {
  return (
    <View class="flex-row items-center gap-1.5 rounded-full border border-[#3a3228] px-2.5 py-1">
      <Text style={{ fontSize: 9, color: COLORS.faint }}>{props.label}</Text>
      <Text style={{ fontSize: 11, color: props.color, fontWeight: "700" }}>{props.value}</Text>
    </View>
  );
}

function ConflictCard(props: {
  conflict: SyncConflict;
  resolving: number | null;
  onResolve: (workId: number, choice: string) => void;
}) {
  const c = props.conflict;
  const local = c.local;
  const remote = c.remote;
  return (
    <View class="gap-3 rounded-[14px] border border-[#4a3b2a] p-3" style={{ backgroundColor: "#1d1812" }}>
      <View class="flex-row items-center justify-between gap-2">
        <View class="gap-0.5">
          <Text style={{ fontSize: 12, color: COLORS.text }}>{c.title}</Text>
          <Text style={{ fontSize: 9, color: COLORS.faint }}>{c.media_type === "book" ? "图书" : c.media_type === "tv" ? "剧集" : "电影"} · 两边都改过</Text>
        </View>
        <Text style={{ fontSize: 9, color: COLORS.clay }}>CONFLICT</Text>
      </View>
      <View class="flex-row flex-wrap gap-2">
        <VersionBox label="本地" status={local.status} rating={local.rating} review={local.review} color={COLORS.amber} type={c.media_type} />
        <VersionBox label="豆瓣" status={remote.status} rating={remote.rating} review={remote.review} color={COLORS.sage} type={c.media_type} />
      </View>
      <View class="flex-row flex-wrap items-center gap-2">
        <Button label="保留本地并推送" small tone="line" onPress={() => props.onResolve(c.work_id, "local")} disabled={props.resolving === c.work_id} />
        <Button label="采用豆瓣" small tone="ghost" onPress={() => props.onResolve(c.work_id, "remote")} disabled={props.resolving === c.work_id} />
        <Button label="合并（本地优先，补空缺）" small tone="ghost" onPress={() => props.onResolve(c.work_id, "merge")} disabled={props.resolving === c.work_id} />
      </View>
    </View>
  );
}

function VersionBox(props: {
  label: string;
  status: string;
  rating: number | null;
  review: string;
  color: string;
  type: string;
}) {
  return (
    <View class="flex-1 gap-1.5 rounded-[10px] border border-[#3a3125] p-2.5" style={{ minWidth: 210, backgroundColor: "#13110d" }}>
      <Text style={{ fontSize: 9, letterSpacing: 1, color: props.color }}>{props.label}</Text>
      <Text style={{ fontSize: 9, color: COLORS.muted }}>{statusLabel(props.type, props.status)} · {props.rating ? `${props.rating.toFixed(1)} 星` : "无评分"}</Text>
      <Text class="line-clamp-3" style={{ fontSize: 9, lineHeight: 16, color: COLORS.faint }}>{props.review || "（无短评）"}</Text>
    </View>
  );
}
