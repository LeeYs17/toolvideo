from __future__ import annotations

import json
import math
from datetime import datetime
from pathlib import PurePosixPath
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AspectRatio = Literal['9:16', '16:9', '1:1', '4:5']
ProjectStatus = Literal['draft', 'ready', 'archived']


class ProjectMedia(BaseModel):
    id: str
    path: str
    kind: Literal['video', 'audio', 'image']
    source: Literal['imported', 'generated']

    @field_validator('path')
    @classmethod
    def validate_media_path(cls, value: str) -> str:
        if not value or value.strip() == '':
            raise ValueError('media path cannot be empty')
        resolved = PurePosixPath(value)
        if resolved.is_absolute() or '..' in resolved.parts:
            raise ValueError('media path traversal is not allowed')
        return value


class TimelineItem(BaseModel):
    id: str
    clipId: str
    mediaAssetId: str | None = None
    timelineStart: float | None = None
    timelineEnd: float | None = None
    mediaType: Literal['video', 'audio', 'image'] | None = None
    start: float = Field(ge=0)
    duration: float = Field(ge=0)
    in_: float = Field(alias='in', ge=0)
    out: float = Field(ge=0)
    sourceStart: float | None = None
    sourceEnd: float | None = None
    speed: float = Field(default=1, gt=0)

    model_config = ConfigDict(populate_by_name=True)

    @field_validator('timelineStart', 'timelineEnd', 'sourceStart', 'sourceEnd')
    @classmethod
    def ensure_optional_ranges_are_finite_and_non_negative(cls, value: float | None) -> float | None:
        if value is not None and (not math.isfinite(value) or value < 0):
            raise ValueError('timeline and source bounds must be finite and non-negative')
        return value

    @field_validator('speed')
    @classmethod
    def ensure_speed_is_finite_and_positive(cls, value: float) -> float:
        if not math.isfinite(value) or value <= 0:
            raise ValueError('speed must be finite and greater than zero')
        return value

    @model_validator(mode='after')
    def ensure_ordered_ranges(self) -> 'TimelineItem':
        if self.timelineStart is not None and self.timelineEnd is not None and self.timelineEnd < self.timelineStart:
            raise ValueError('timelineEnd must be greater than or equal to timelineStart')
        if self.sourceStart is not None and self.sourceEnd is not None and self.sourceEnd < self.sourceStart:
            raise ValueError('sourceEnd must be greater than or equal to sourceStart')
        return self

    @field_validator('sourceStart', 'sourceEnd')
    @classmethod
    def ensure_optional_source_bounds(cls, value: float | None) -> float | None:
        if value is not None and value < 0:
            raise ValueError('source bounds must be non-negative')
        return value

    @field_validator('out')
    @classmethod
    def ensure_out_valid(cls, value: float, info: Any) -> float:
        data = info.data
        if 'in_' in data and value < data['in_']:
            raise ValueError('out must be greater than or equal to in')
        if 'sourceEnd' in data and data['sourceEnd'] is not None and value > data['sourceEnd']:
            raise ValueError('out exceeds sourceEnd')
        return value


class TimelineTrack(BaseModel):
    id: str
    type: Literal['video', 'audio']
    items: list[TimelineItem]


class Timeline(BaseModel):
    tracks: list[TimelineTrack]
    markers: list[dict[str, Any]] = []


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str | None = None
    aspect_ratio: AspectRatio = '16:9'
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    fps: float = Field(gt=0)
    duration: float = Field(ge=0)
    status: ProjectStatus = 'draft'
    media: list[ProjectMedia] = []


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    aspect_ratio: AspectRatio | None = None
    width: int | None = Field(default=None, gt=0)
    height: int | None = Field(default=None, gt=0)
    fps: float | None = Field(default=None, gt=0)
    duration: float | None = Field(default=None, ge=0)
    status: ProjectStatus | None = None
    media: list[ProjectMedia] | None = None


class ProjectRecord(ProjectCreate):
    id: str
    timeline_version: int = 0
    created_at: datetime
    updated_at: datetime
    is_archived: bool = False


class TimelinePutRequest(BaseModel):
    schema_version: int = Field(default=1, ge=1)
    tracks: list[TimelineTrack]
    settings: dict[str, Any] = {}
    expected_version: int = Field(ge=0)

    @field_validator('tracks')
    @classmethod
    def validate_tracks(cls, value: list[TimelineTrack]) -> list[TimelineTrack]:
        seen_track_ids: set[str] = set()
        for track in value:
            if track.id in seen_track_ids:
                raise ValueError('duplicate track id in same timeline')
            seen_track_ids.add(track.id)

            seen_item_ids: set[str] = set()
            for item in track.items:
                if item.id in seen_item_ids:
                    raise ValueError('duplicate item id in same track')
                seen_item_ids.add(item.id)
        return value

    @field_validator('settings')
    @classmethod
    def validate_settings(cls, value: dict[str, Any]) -> dict[str, Any]:
        timeline_start = value.get('timelineStart')
        timeline_end = value.get('timelineEnd')
        if timeline_start is not None and timeline_end is not None and timeline_end < timeline_start:
            raise ValueError('timelineEnd must be greater than or equal to timelineStart')
        return value


class MediaAssetRecord(BaseModel):
    id: str
    project_id: str
    original_name: str
    stored_name: str
    media_type: Literal['video', 'audio', 'image']
    mime_type: str
    file_size: int
    relative_path: str
    checksum_sha256: str
    width: int | None = None
    height: int | None = None
    duration: float | None = None
    fps: float | None = None
    video_codec: str | None = None
    audio_codec: str | None = None
    sample_rate: int | None = None
    channels: int | None = None
    thumbnail_path: str | None = None
    status: Literal['uploading', 'processing', 'ready', 'failed'] = 'ready'
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime


class ApiError(BaseModel):
    code: str
    message: str
    currentVersion: int | None = None


class ErrorEnvelope(BaseModel):
    error: ApiError


class RenderCreateRequest(BaseModel):
    preset: Literal['draft', 'standard', 'high'] = 'standard'
    expected_timeline_version: int = Field(ge=0)
    filename: str | None = Field(default=None, max_length=120, pattern=r'^[^/\\]*$')


class EditAction(BaseModel):
    type: str = Field(..., pattern='^(trim|scale|crop|filter)$')
    clipId: str
    start: float
    duration: float | None = None
    params: dict[str, str | int | bool] | None = None


class EditPlan(BaseModel):
    planId: str
    projectId: str
    outputName: str
    outputDir: str
    actions: list[EditAction]
