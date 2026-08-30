from __future__ import annotations

import math
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any


class RenderValidationError(ValueError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class Segment:
    clip_id: str
    media_asset_id: str
    media_type: str
    source_relative_path: str
    timeline_start: float
    timeline_end: float
    source_start: float
    source_end: float
    speed: float
    duration: float
    embedded: bool = False
    volume: float = 1.0


@dataclass(frozen=True)
class RenderPlan:
    render_id: str
    project_id: str
    timeline_version: int
    width: int
    height: int
    fps: float
    duration: float
    background_color: str
    visual_segments: tuple[Segment, ...]
    audio_segments: tuple[Segment, ...]
    preset: str
    output_relative_path: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, value: dict[str, Any]) -> "RenderPlan":
        return cls(**{**value, "visual_segments": tuple(Segment(**item) for item in value["visual_segments"]), "audio_segments": tuple(Segment(**item) for item in value["audio_segments"])})


UNSUPPORTED_KEYS = {"transition", "transitions", "effect", "effects", "keyframes", "crop", "transform", "text", "caption"}


def _finite_positive(value: Any) -> bool:
    return isinstance(value, (int, float)) and math.isfinite(value) and value > 0


def _safe_source_path(root: Path, relative: str) -> Path:
    candidate = (root / relative).resolve()
    try:
        candidate.relative_to(root.resolve())
    except ValueError as exc:
        raise RenderValidationError("INVALID_MEDIA_PATH", "Media path escapes the storage root.") from exc
    return candidate


def compile_render_plan(render_id: str, project: Any, timeline: Any, assets: dict[str, Any], storage_root: Path, preset: str) -> RenderPlan:
    if not timeline:
        raise RenderValidationError("TIMELINE_NOT_FOUND", "Timeline not found.")
    if preset not in {"draft", "standard", "high"} or not all((_finite_positive(project.width), _finite_positive(project.height), _finite_positive(project.fps))) or int(project.width) % 2 or int(project.height) % 2:
        raise RenderValidationError("INVALID_OUTPUT_SETTINGS", "Invalid project render settings.")
    tracks = timeline.get("tracks", [])
    settings = timeline.get("settings", {})
    if any(key in settings and settings[key] for key in UNSUPPORTED_KEYS):
        raise RenderValidationError("UNSUPPORTED_TIMELINE_FEATURE", "Timeline contains an unsupported render feature.")
    visual: list[Segment] = []
    audio: list[Segment] = []
    for track in tracks:
        track_type = track.get("type")
        for item in track.get("items", []):
            if any(key in item and item[key] for key in UNSUPPORTED_KEYS):
                raise RenderValidationError("UNSUPPORTED_TIMELINE_FEATURE", f"Clip {item.get('id', '')} contains an unsupported render feature.")
            media_id = item.get("mediaAssetId")
            asset = assets.get(media_id)
            if not asset:
                raise RenderValidationError("MEDIA_NOT_FOUND", "Timeline media asset was not found.")
            if asset.project_id != project.id:
                raise RenderValidationError("MEDIA_PROJECT_MISMATCH", "Media asset belongs to another project.")
            if asset.status != "ready":
                raise RenderValidationError("MEDIA_NOT_READY", "Media asset is not ready.")
            source_path = _safe_source_path(storage_root, asset.relative_path)
            if not source_path.is_file():
                raise RenderValidationError("MEDIA_FILE_MISSING", "Stored media file is missing.")
            media_type = item.get("mediaType") or asset.media_type
            if media_type != asset.media_type or (track_type == "audio" and media_type != "audio") or (track_type == "video" and media_type not in {"video", "image"}):
                raise RenderValidationError("INVALID_CLIP_RANGE", "Clip media type is incompatible with its track.")
            start = item.get("timelineStart")
            if start is None: start = item.get("start", 0)
            end = item.get("timelineEnd")
            if end is None: end = start + item.get("duration", 0)
            speed = item.get("speed")
            if speed is None: speed = 1
            source_start = item.get("sourceStart")
            if source_start is None: source_start = item.get("in", 0)
            source_end = item.get("sourceEnd")
            if source_end is None: source_end = item.get("out", source_start + (end - start) * speed)
            if not all(isinstance(value, (int, float)) and math.isfinite(value) for value in (start, end, source_start, source_end)) or start < 0 or end <= start or source_start < 0 or source_end <= source_start:
                raise RenderValidationError("INVALID_CLIP_RANGE", "Clip has an invalid timeline or source range.")
            if not _finite_positive(speed):
                raise RenderValidationError("INVALID_SPEED", "Clip speed must be finite and greater than zero.")
            if media_type != "image" and asset.duration is not None and source_end > asset.duration + 1e-6:
                raise RenderValidationError("SOURCE_RANGE_EXCEEDED", "Clip source range exceeds media duration.")
            if media_type != "image" and abs((source_end - source_start) / speed - (end - start)) > 1e-3:
                raise RenderValidationError("INVALID_CLIP_RANGE", "Source range, speed, and timeline duration are inconsistent.")
            segment = Segment(item["id"], media_id, media_type, asset.relative_path, float(start), float(end), float(source_start), float(source_end), float(speed), float(end - start))
            if track_type == "video":
                visual.append(segment)
                if media_type == "video" and asset.audio_codec:
                    audio.append(Segment(**{**asdict(segment), "embedded": True}))
            else:
                audio.append(segment)
    if not visual and not audio:
        raise RenderValidationError("EMPTY_TIMELINE", "Timeline contains no renderable clips.")
    visual.sort(key=lambda item: item.timeline_start)
    for left, right in zip(visual, visual[1:]):
        if right.timeline_start < left.timeline_end - 1e-6:
            raise RenderValidationError("UNSUPPORTED_VISUAL_OVERLAP", "Overlapping visual clips are not supported in Phase 4A.")
    max_end = max([segment.timeline_end for segment in visual + audio], default=0)
    duration = max(float(settings.get("timelineEnd") or 0), max_end)
    if not _finite_positive(duration):
        raise RenderValidationError("INVALID_OUTPUT_SETTINGS", "Render duration must be positive.")
    output = f"projects/{project.id}/exports/{render_id}/output.mp4"
    _safe_source_path(storage_root, output)
    return RenderPlan(render_id, project.id, project.timeline_version, int(project.width), int(project.height), float(project.fps), duration, "black", tuple(visual), tuple(audio), preset, output)


def atempo_chain(speed: float) -> str:
    values: list[float] = []
    while speed > 2:
        values.append(2.0); speed /= 2
    while speed < 0.5:
        values.append(0.5); speed /= 0.5
    values.append(speed)
    return ",".join(f"atempo={value:g}" for value in values)


def build_ffmpeg_args(plan: RenderPlan, storage_root: Path, temp_output: Path, ffmpeg_path: str) -> list[str]:
    args = [ffmpeg_path, "-hide_banner", "-y"]
    indexes: list[tuple[Segment, int, str]] = []
    for segment in plan.visual_segments:
        if segment.media_type == "image":
            args += ["-loop", "1", "-t", f"{segment.duration:g}"]
        source = _safe_source_path(storage_root, segment.source_relative_path)
        if not source.is_file():
            raise RenderValidationError("MEDIA_FILE_MISSING", "Stored media file disappeared before rendering.")
        args += ["-i", str(source)]
        indexes.append((segment, len(indexes), "visual"))
    for segment in plan.audio_segments:
        source = _safe_source_path(storage_root, segment.source_relative_path)
        if not source.is_file():
            raise RenderValidationError("MEDIA_FILE_MISSING", "Stored media file disappeared before rendering.")
        args += ["-i", str(source)]
        indexes.append((segment, len(indexes), "audio"))
    filters: list[str] = []
    visual_labels: list[str] = []
    cursor = 0.0
    for number, segment in enumerate(plan.visual_segments):
        if segment.timeline_start > cursor + 1e-6:
            label = f"gap{number}"; filters.append(f"color=c={plan.background_color}:s={plan.width}x{plan.height}:r={plan.fps:g}:d={segment.timeline_start-cursor:g}[{label}]"); visual_labels.append(label)
        input_index = next(index for item, index, kind in indexes if item is segment and kind == "visual")
        label = f"v{number}"
        if segment.media_type == "image":
            chain = f"[{input_index}:v]trim=duration={segment.duration:g},setpts=PTS-STARTPTS"
        else:
            chain = f"[{input_index}:v]trim=start={segment.source_start:g}:end={segment.source_end:g},setpts=(PTS-STARTPTS)/{segment.speed:g}"
        filters.append(f"{chain},scale={plan.width}:{plan.height}:force_original_aspect_ratio=decrease,pad={plan.width}:{plan.height}:(ow-iw)/2:(oh-ih)/2:color={plan.background_color},fps={plan.fps:g},format=yuv420p[{label}]")
        visual_labels.append(label); cursor = segment.timeline_end
    if cursor < plan.duration - 1e-6:
        filters.append(f"color=c={plan.background_color}:s={plan.width}x{plan.height}:r={plan.fps:g}:d={plan.duration-cursor:g}[gapend]"); visual_labels.append("gapend")
    if visual_labels:
        filters.append("".join(f"[{label}]" for label in visual_labels) + f"concat=n={len(visual_labels)}:v=1:a=0[vout]")
    else:
        filters.append(f"color=c={plan.background_color}:s={plan.width}x{plan.height}:r={plan.fps:g}:d={plan.duration:g}[vout]")
    audio_labels: list[str] = []
    for number, segment in enumerate(plan.audio_segments):
        input_index = next(index for item, index, kind in indexes if item is segment and kind == "audio")
        label = f"a{number}"; delay = max(0, round(segment.timeline_start * 1000))
        filters.append(f"[{input_index}:a]atrim=start={segment.source_start:g}:end={segment.source_end:g},asetpts=PTS-STARTPTS,{atempo_chain(segment.speed)},aresample=48000,volume={segment.volume:g},adelay={delay}|{delay},apad,atrim=duration={plan.duration:g}[{label}]")
        audio_labels.append(label)
    if audio_labels:
        filters.append("".join(f"[{label}]" for label in audio_labels) + f"amix=inputs={len(audio_labels)}:duration=longest:normalize=0,alimiter=limit=0.95,atrim=duration={plan.duration:g}[aout]")
    else:
        filters.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={plan.duration:g}[aout]")
    crf, encoding_preset = {"draft": (28, "veryfast"), "standard": (23, "medium"), "high": (18, "slow")}[plan.preset]
    args += ["-filter_complex", ";".join(filters), "-map", "[vout]", "-map", "[aout]", "-t", f"{plan.duration:g}", "-c:v", "libx264", "-preset", encoding_preset, "-crf", str(crf), "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", "-movflags", "+faststart", "-progress", "pipe:1", "-nostats", str(temp_output)]
    return args


def progress_percent(line: str, duration: float, previous: float = 0) -> float:
    if not line.startswith(("out_time_us=", "out_time_ms=")) or not _finite_positive(duration):
        return previous
    try:
        current = float(line.split("=", 1)[1]) / 1_000_000
    except ValueError:
        return previous
    if not math.isfinite(current):
        return previous
    return max(previous, min(99.0, max(0.0, current / duration * 100)))
