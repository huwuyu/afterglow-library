export type MediaType = "movie" | "tv" | "music" | "book";
export type EntryStatus = "" | "done" | "wish" | "doing" | "dropped" | "browsed";
export type View = "library" | "series" | "discover" | "import" | "settings" | "detail" | "rec" | "person" | "external";

export interface Entry {
  status: EntryStatus;
  status_label?: string;
  rating: number | null;
  review: string;
  favorite: boolean;
  progress: number;
  remote_synced_at?: string | null;
  remote_snapshot?: any;
  started_at?: string | null;
  finished_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Work {
  id: number;
  media_type: MediaType;
  type_label?: string;
  title: string;
  title_zh?: string;
  title_en?: string;
  original_title?: string;
  year?: number | null;
  creator?: string;
  creators?: string[];
  genres?: string[];
  countries?: string[];
  languages?: string[];
  tags?: string[];
  summary?: string;
  cover_url?: string;
  douban_id?: string | null;
  douban_url?: string;
  douban_rating?: number | null;
  douban_votes?: number | null;
  imdb_id?: string | null;
  imdb_rating?: number | null;
  imdb_votes?: number | null;
  tmdb_id?: string | null;
  tmdb_rating?: number | null;
  tmdb_votes?: number | null;
  tmdb_url?: string;
  summary_zh?: string;
  summary_en?: string;
  runtime_minutes?: number | null;
  episodes_count?: number | null;
  seasons_count?: number | null;
  season_number?: number | null;
  series_id?: number | null;
  series_order?: number | null;
  entry: Entry | null;
  series_works?: Work[];
  series?: Series | null;
  metadata?: any;
  summary_source?: string | null;
  source?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Series {
  id: number;
  slug: string;
  title: string;
  original_title?: string;
  media_type: MediaType;
  type_label?: string;
  kind: string;
  overview: string;
  cover_url: string;
  count?: number;
  done_count?: number;
  remote_seasons?: { season_number: number; title: string; year?: string; episodes_count?: number; cover_url?: string }[];
  works: Work[];
}

export interface Stats {
  total: number;
  status: Record<string, number>;
  rated: number;
  avg_rating: number;
  favorites: number;
  reviews: number;
  by_type: Record<string, { total: number; done: number; wish: number; doing: number; dropped: number; rating: number; rated: number }>;
  top_genres: [string, number][];
  top_creators: [string, number][];
}

export interface Episode {
  work_id?: number;
  season: number;
  episode: number;
  title: string;
  title_zh?: string;
  title_en?: string;
  summary?: string;
  summary_zh?: string;
  summary_en?: string;
  air_date?: string;
  cover_url?: string;
  cast?: string[];
  douban_id?: string;
}

export interface CastMember {
  name: string;
  person_id?: string | null;
  image_url?: string;
}

export interface PersonWork {
  media_type: MediaType;
  title: string;
  year?: number | null;
  creator?: string;
  cover_url?: string;
  douban_id?: string | null;
  imdb_id?: string | null;
  tmdb_id?: string | null;
  douban_rating?: number | null;
  genres?: string[];
  type_label?: string;
  summary?: string;
  work_id?: number | null;
}

export interface Person {
  id: string;
  name: string;
  douban_id?: string;
  imdb_id?: string;
  image_url?: string;
  bio?: string;
  source?: string;
  works: PersonWork[];
}

export interface PersonaAxis {
  key: string;
  label: string;
  left: string;
  right: string;
  value: number;
  letter: string;
}

export interface Persona {
  code: string;
  name: string;
  epithet: string;
  meaning: string;
  summary: string;
  shadow: string;
  note: string;
  axes: PersonaAxis[];
  keywords: string[];
  top_genres: { name: string; count: number }[];
  top_creators: { name: string; count: number }[];
  top_countries: { name: string; count: number }[];
  media_mix: { type: MediaType; label: string; count: number; percent: number }[];
  stats: {
    total: number; rated: number; avg_rating: number; favorites: number;
    reviews: number; review_avg: number; rating_style: string;
  };
  evidence: string[];
  top_works: { id: number; title: string; media_type: MediaType; rating: number; cover_url: string; year?: number }[];
}

export interface Candidate {
  media_type: MediaType;
  type_label?: string;
  title: string;
  original_title?: string;
  year?: number | null;
  creator?: string;
  creators?: string[];
  genres?: string[];
  countries?: string[];
  tags?: string[];
  summary?: string;
  cover_url?: string;
  douban_id?: string | null;
  imdb_id?: string | null;
  douban_rating?: number | null;
  imdb_rating?: number | null;
  runtime_minutes?: number | null;
  episodes_count?: number | null;
}

export interface Recommendation {
  candidate_id: number;
  rank: number;
  score: number;
  reason: string;
  shared: string[];
  work: Candidate;
}

export interface AuthStatus {
  logged_in: boolean;
  user_id: string;
  user_name: string;
  cookie_names: string[];
  masked: string;
  storage: string;
}

export interface Settings {
  display_name: string;
  douban_user_id: string;
  persona_note: string;
  poster_scale?: string;
  person_poster_scale?: string;
  douban_last_sync?: string;
  rating_sources?: string;
  persist_sources?: string;
  actor_sources?: string;
  show_ratings?: string;
  show_reviews?: string;
  hover_delay?: string;
  content_language?: string;
  sync_douban?: string;
}

export interface SummaryJob {
  running: boolean;
  total: number;
  done: number;
  updated: number;
  summary_updated?: number;
  actors_updated?: number;
  skipped?: number;
  items?: { title: string; ok: boolean; skipped?: boolean; summary?: boolean; actors?: boolean; tmdb?: boolean }[];
  failed: number;
  message: string;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface SyncConflict {
  work_id: number;
  title: string;
  media_type: MediaType;
  douban_id: string;
  local: { status: string; rating: number | null; review: string };
  remote: { status: string; rating: number | null; review: string };
  base: { status: string; rating: number | null; review: string };
}

export interface SyncRemoved {
  work_id: number;
  title: string;
  media_type: MediaType;
  douban_id: string;
  local: { status: string; rating: number | null; review: string };
  base: { status: string; rating: number | null; review: string };
}

export interface SyncResult {
  ok: boolean;
  added: number;
  pulled: number;
  pushed: number;
  unchanged: number;
  pending: { work_id: number; title: string; message: string }[];
  conflicts: SyncConflict[];
  removed?: SyncRemoved[];
  complete?: boolean;
  errors: string[];
  remote_count: number;
}

export interface Bootstrap {
  app: { name: string; version: string };
  works: Work[];
  series: Series[];
  stats: Stats;
  profile: Persona;
  settings: Settings;
  auth: AuthStatus;
  capabilities: { lightpanda: boolean; douban_login: boolean };
}

export interface SearchResult {
  media_type: MediaType;
  type_label?: string;
  title: string;
  original_title?: string;
  year?: number | null;
  creator?: string;
  creators?: string[];
  genres?: string[];
  countries?: string[];
  summary?: string;
  cover_url?: string;
  douban_id?: string | null;
  imdb_id?: string | null;
  douban_rating?: number | null;
  in_library?: boolean;
  library_id?: number | null;
}

export interface ImportResult {
  ok: boolean;
  imported: number;
  updated: number;
  skipped: number;
  failed: number;
  by_type: Record<string, number>;
  message: string;
}
