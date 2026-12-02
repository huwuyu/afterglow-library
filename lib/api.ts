const API_BASE = "http://127.0.0.1:8001";

export { API_BASE };

export function asset(url: string): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) {
    if (url.includes("image.tmdb.org") || url.includes("m.media-amazon.com")) return API_BASE + "/api/image?url=" + encodeURIComponent(url);
    return url;
  }
  if (url.startsWith("data:")) return url;
  return API_BASE + url;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(API_BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
  if (!response.ok) {
    const message = data?.message || data?.detail?.[0]?.msg || data?.detail || `请求失败 (${response.status})`;
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }
  return data as T;
}

export async function tmdbStatus(): Promise<any> {
  return request("/api/tmdb/status");
}

export async function saveTmdbCredential(value: string): Promise<any> {
  return request("/api/tmdb/auth", { method: "POST", body: JSON.stringify({ value }) });
}

export async function clearTmdbCredential(): Promise<any> {
  return request("/api/tmdb/auth", { method: "DELETE" });
}

export async function bootstrap(): Promise<any> {
  return request("/api/bootstrap");
}

export async function searchWorks(q: string, mediaType: string): Promise<{ results: any[] }> {
  return request(`/api/search?q=${encodeURIComponent(q)}&media_type=${encodeURIComponent(mediaType)}&limit=12`);
}

export async function addWork(payload: any): Promise<any> {
  return request("/api/works", { method: "POST", body: JSON.stringify(payload) });
}

export async function patchEntry(workId: number, patch: any): Promise<any> {
  return request(`/api/works/${workId}/entry`, { method: "PATCH", body: JSON.stringify(patch) });
}

export async function removeEntry(workId: number): Promise<any> {
  return request(`/api/works/${workId}/entry`, { method: "DELETE" });
}

export async function workEpisodes(workId: number): Promise<any> {
  return request(`/api/works/${workId}/episodes`);
}

export async function dataAudit(): Promise<any> {
  return request("/api/data-audit");
}

export async function workSources(workId: number): Promise<any> {
  return request(`/api/works/${workId}/sources`);
}

export async function workSourceBundle(workId: number, source: string, lang = "zh"): Promise<any> {
  return request(`/api/works/${workId}/source/${source}?lang=${lang}`);
}

export async function seriesSeasons(seriesId: number): Promise<any> {
  return request(`/api/series/${seriesId}/seasons`);
}

export async function openRemoteSeason(seriesId: number, seasonNumber: number): Promise<any> {
  return request(`/api/series/${seriesId}/seasons/${seasonNumber}/open`, { method: "POST" });
}

export async function workPosters(workId: number): Promise<any> {
  return request(`/api/works/${workId}/posters`);
}

export async function workCast(workId: number, lang = "zh"): Promise<any> {
  return request(`/api/works/${workId}/cast?lang=${lang}`);
}

export async function resolvePerson(name: string): Promise<any> {
  return request(`/api/people/resolve?name=${encodeURIComponent(name)}`);
}

export async function getPerson(id: string): Promise<any> {
  return request(`/api/people/${encodeURIComponent(id)}`);
}

export async function previewWork(mediaType: string, doubanId: string, title = "", year = 0): Promise<any> {
  const params = new URLSearchParams({ media_type: mediaType, douban_id: doubanId, title, year: String(year || 0), enrich: "1" });
  return request(`/api/preview?${params.toString()}`);
}

export async function refreshWork(workId: number, persist = true): Promise<any> {
  return request(`/api/works/${workId}/refresh?persist=${persist ? 1 : 0}`, { method: "POST" });
}

export async function startSummaryRefresh(limit = 400, force = false): Promise<any> {
  return request(`/api/works/refresh-summaries?limit=${limit}&force=${force ? 1 : 0}`, { method: "POST" });
}

export async function stopSummaryRefresh(): Promise<any> {
  return request("/api/works/refresh-summaries/stop", { method: "POST" });
}

export async function summaryRefreshStatus(): Promise<any> {
  return request("/api/works/refresh-summaries/status");
}

export async function summaryStats(): Promise<any> {
  return request("/api/summary-stats");
}

export async function syncDouban(): Promise<any> {
  return request("/api/sync/douban?max_items=500", { method: "POST" });
}

export async function resolveSync(workId: number, choice: string): Promise<any> {
  return request("/api/sync/douban/resolve", { method: "POST", body: JSON.stringify({ work_id: workId, choice }) });
}

export async function enrichWork(workId: number): Promise<any> {
  return request(`/api/works/${workId}/enrich`, { method: "POST" });
}

export async function loadRecommendations(refresh = false): Promise<any> {
  return request(`/api/recommendations?limit=8&refresh=${refresh ? 1 : 0}`);
}

export async function saveRecommendation(id: number, payload: any): Promise<any> {
  return request(`/api/recommendations/${id}/save`, { method: "POST", body: JSON.stringify(payload) });
}

export async function loginDouban(cookie: string, userId: string): Promise<any> {
  return request("/api/auth/douban", { method: "POST", body: JSON.stringify({ cookie, user_id: userId || null }) });
}

export async function logoutDouban(): Promise<any> {
  return request("/api/auth/douban", { method: "DELETE" });
}

export async function importDouban(userId: string, types: string[], maxItems = 300): Promise<any> {
  return request("/api/import/douban", {
    method: "POST",
    body: JSON.stringify({ user_id: userId, types, max_items: maxItems }),
  });
}

export async function saveSettings(payload: any): Promise<any> {
  return request("/api/settings", { method: "PATCH", body: JSON.stringify(payload) });
}

export function parseSources(value: string | undefined, fallback = ["tmdb", "douban", "imdb", "actors"]): string[] {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === "string");
  } catch {}
  return fallback;
}

export function mediaLabel(type: string, lang: string = "zh"): string {
  if (lang === "en") return ({ movie: "Film", tv: "Series", music: "Music", book: "Book" } as Record<string, string>)[type] || type;
  return ({ movie: "电影", tv: "剧集", music: "音乐", book: "图书" } as Record<string, string>)[type] || type;
}

export function statusLabel(type: string, status: string): string {
  if (status === "done") return ({ movie: "已看", tv: "已看", music: "已听", book: "已读" } as Record<string, string>)[type] || "已完成";
  if (status === "wish") return ({ movie: "想看", tv: "想看", music: "想听", book: "想读" } as Record<string, string>)[type] || "想做";
  if (status === "doing") return "进行中";
  if (status === "browsed") return "仅浏览";
  if (status === "dropped") return "搁置";
  return "未标记";
}
