# AI Video Editor Architecture

## Current system

The project is a TypeScript/Python monorepo containing:

- `apps/web`: Next.js 14 editor UI.
- `apps/desktop`: Tauri packaging skeleton only.
- `packages/shared`: initial project and edit-plan TypeScript contracts.
- `packages/video-engine`: validated FFmpeg argument builder; it does not execute renders.
- `services/api`: FastAPI, SQLAlchemy persistence, project timelines, and media storage.
- `services/ai-engine`: schema-only AI plan contract; it does not call a model or execute commands.

Phase 3A is the current completed implementation boundary. Timeline editing, undo/redo, rendering, workers, WebSockets, and AI generation are not implemented.

## Frontend

The App Router entry point renders a client-side `EditorShell`. It owns project loading, media uploads, timeline saves, preview selection, and playback orchestration. Zustand stores separate:

- Project list, active project, and save status.
- Persisted timeline data and dirty state.
- Transient playback time, rate, play state, duration, and selection.

Playback and selection state are not included in timeline save requests.

The timeline renders seconds-based coordinates as `seconds * pixelsPerSecond`. Its scrolling viewport is measured with `ResizeObserver`. The measured width drives both ruler tick coverage and fit-to-view calculations. Track headers use sticky positioning, while clips and the track playhead remain in scroll-content coordinates.

The preview resolves the active visual clip independently from audio clips. Explicit timeline seek updates the preview even while paused. Playback follows visual clip changes, and a timeline gap clears the preview. Phase 3A uses the first active visual clip in track order and has no multi-layer compositor.

## Backend and persistence

FastAPI exposes project CRUD, optimistic-versioned timeline GET/PUT, media upload/list/get/delete, file delivery, and thumbnail delivery. SQLAlchemy stores:

- `Project`
- `ProjectTimeline`
- `MediaAsset`

Timeline tracks and settings are JSON strings in SQLite. The API validates requests with Pydantic and rejects duplicate track/item IDs, invalid media paths, invalid source windows, and stale timeline versions.

Tables are currently created with `Base.metadata.create_all()`. There is no migration framework yet.

Configuration:

- `DATABASE_URL`: SQLAlchemy database URL. The default `sqlite:///./ai_video_editor.db` is relative to the backend process working directory.
- `MEDIA_STORAGE_ROOT`: media, thumbnail, proxy, and export root. Default: `./data`.
- `CORS_ORIGINS`: comma-separated allowed frontend origins.
- `FFMPEG_PATH` and `FFPROBE_PATH`: optional executable overrides; otherwise tools are resolved from `PATH`.
- `NEXT_PUBLIC_API_BASE_URL`: frontend API origin and Next Image remote origin.

Use absolute test paths when isolating acceptance data. Runtime databases and media directories are excluded from Git.

## Media processing

Uploads are stored under project-specific directories and never overwrite source files. The service computes SHA-256 metadata and probes media with FFprobe. Pillow handles image metadata/thumbnails; FFmpeg creates video thumbnails; audio receives a generated placeholder thumbnail.

FFmpeg and FFprobe commands use argument arrays without shell interpolation. The video-engine package currently builds arguments only; there is no render execution pipeline.

## Schema boundaries

The FastAPI timeline schema is the active persistence contract. The older shared `ProjectDocument` schema is retained for scaffold tests but does not yet express all media/timeline fields used by the API. This mismatch is known and does not block Phase 3A.

## Verification

Phase 3A verification includes TypeScript typecheck, ESLint, Vitest, Pytest, production build, shared/video-engine tests, and Playwright browser acceptance against isolated SQLite/media storage. Browser acceptance covers media upload and metadata, timeline save/reload, ruler resize/scroll, preview-follow behavior, selection, playback, and transient-state exclusion.

## Known limitations

- Track types are currently `video` and `audio`; image clips use a visual/video track.
- No overlay compositor, audio mixer, waveform, or virtualization.
- No drag, trim, split, snap, collision policy, or timeline undo/redo.
- No render/export execution, worker, WebSocket progress, or AI generation flow.
- Active project selection is transient and is not restored automatically after a full reload.
- Upload handling currently buffers the complete file before applying the configured size limit.
