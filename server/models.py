from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field


MediaType = str  # movie | tv | music | book
Status = str  # done | wish | doing | dropped


class EntryPatch(BaseModel):
    status: Optional[Status] = None
    rating: Optional[float] = Field(default=None, ge=0, le=10, multiple_of=0.5)
    review: Optional[str] = None
    favorite: Optional[bool] = None
    progress: Optional[float] = Field(default=None, ge=0, le=1)
    sync_remote: Optional[bool] = None


class WorkCreate(BaseModel):
    media_type: MediaType
    douban_id: Optional[str] = None
    imdb_id: Optional[str] = None
    title: Optional[str] = None
    year: Optional[int] = None
    creator: Optional[str] = None
    summary: Optional[str] = None
    cover_url: Optional[str] = None
    genres: list[str] = Field(default_factory=list)
    status: Status = "wish"
    rating: Optional[float] = Field(default=None, ge=0, le=10, multiple_of=0.5)
    review: str = ""
    enrich: bool = True
    sync_remote: bool = True


class ImportRequest(BaseModel):
    user_id: str
    types: list[MediaType] = Field(default_factory=lambda: ["movie", "book", "music"])
    max_items: int = Field(default=300, ge=1, le=500)


class RecommendationSave(BaseModel):
    status: Status = "wish"
    rating: Optional[float] = Field(default=None, ge=0, le=10, multiple_of=0.5)
    review: str = ""
    sync_remote: bool = True


class ManualEntry(BaseModel):
    work_id: int
    status: Status = "wish"
    rating: Optional[float] = Field(default=None, ge=0, le=10, multiple_of=0.5)
    review: str = ""


class SettingPatch(BaseModel):
    douban_user_id: Optional[str] = None
    display_name: Optional[str] = None
    persona_note: Optional[str] = None
    poster_scale: Optional[str] = None
    person_poster_scale: Optional[str] = None
    rating_sources: Optional[str] = None
    persist_sources: Optional[str] = None
    actor_sources: Optional[str] = None
    show_ratings: Optional[str] = None
    show_reviews: Optional[str] = None
    hover_delay: Optional[str] = None
    content_language: Optional[str] = None
    sync_douban: Optional[str] = None


class ApiMessage(BaseModel):
    ok: bool = True
    message: str = ""
    data: Optional[Any] = None


class SyncResolve(BaseModel):
    work_id: int
    choice: str = "local"
