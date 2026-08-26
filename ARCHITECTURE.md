# AI Video Editor Architecture

## Current system

The project is a TypeScript/Python monorepo containing:

- `apps/web`: Next.js 14 editor UI.
- `apps/desktop`: Tauri packaging skeleton only.
- `packages/shared`: initial project and edit-plan TypeScript contracts.
- `packages/video-engine`: validated FFmpeg argument builder; it does not execute renders.
- `services/api`: FastAPI, SQLAlchemy persistence, project timelines, and media storage.
- `services/ai-engine`: schema-only AI plan contract; it does not call a model or execute commands.

Phase 3C is the completed checkpoint. Phase 4A adds the current in-progress minimal local render boundary; distributed rendering, WebSockets, advanced composition, and AI generation are not implemented.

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
- `RenderJob`

Timeline tracks and settings are JSON strings in SQLite. The API validates requests with Pydantic and rejects duplicate track/item IDs, invalid media paths, invalid source windows, and stale timeline versions.

Tables are currently created with `Base.metadata.create_all()`. There is no migration framework yet. Render jobs snapshot a normalized, storage-relative RenderPlan so later timeline edits do not affect running work.

Configuration:

- `DATABASE_URL`: SQLAlchemy database URL. The default `sqlite:///./ai_video_editor.db` is relative to the backend process working directory.
- `MEDIA_STORAGE_ROOT`: media, thumbnail, proxy, and export root. Default: `./data`.
- `CORS_ORIGINS`: comma-separated allowed frontend origins.
- `FFMPEG_PATH` and `FFPROBE_PATH`: optional executable overrides; otherwise tools are resolved from `PATH`.
- `NEXT_PUBLIC_API_BASE_URL`: frontend API origin and Next Image remote origin.

Use absolute test paths when isolating acceptance data. Runtime databases and media directories are excluded from Git.

## Media processing

Uploads are stored under project-specific directories and never overwrite source files. The service computes SHA-256 metadata and probes media with FFprobe. Pillow handles image metadata/thumbnails; FFmpeg creates video thumbnails; audio receives a generated placeholder thumbnail.

FFmpeg and FFprobe commands use argument arrays without shell interpolation. The API render compiler builds a validated filter graph and a single local background worker executes MP4 jobs with polling progress and cancellation. It writes partial output before an atomic final rename. This worker is process-local, concurrency-one, and is not a distributed production queue.

## Schema boundaries

The FastAPI timeline schema is the active persistence contract. The older shared `ProjectDocument` schema is retained for scaffold tests but does not yet express all media/timeline fields used by the API. This mismatch is known and does not block Phase 3A.

## Verification

Verification includes TypeScript typecheck, ESLint, Vitest, Pytest, production build, shared/video-engine tests, Phase 3 regression Playwright suites, Phase 4A browser acceptance, real FFmpeg execution, and FFprobe inspection against isolated SQLite/media storage.

## Known limitations

- Track types are currently `video` and `audio`; image clips use a visual/video track.
- No overlay compositor, waveform, or virtualization. Phase 4A rejects overlapping visuals but mixes audio.
- No transitions, effects, keyframes, subtitle burn-in, GPU/proxy/cloud rendering, WebSocket progress, or AI generation flow.
- The render queue is local and process-bound; queued jobs are not a durable distributed queue.
- Active project selection is transient and is not restored automatically after a full reload.
- Upload handling currently buffers the complete file before applying the configured size limit.
