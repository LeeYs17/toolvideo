# Phase 4A Minimal Render Engine

## Supported scope

Phase 4A renders saved timelines containing video, image, embedded video audio, and external audio clips. It honors timeline/source ranges and positive speed, inserts black visual gaps, scales with preserved aspect ratio, pads to the project canvas, normalizes FPS/pixel format, mixes overlapping audio at 48 kHz, and emits H.264/AAC MP4 with `yuv420p` and fast-start metadata. Draft, Standard, and High are fixed server-side CRF/preset mappings.

Transitions, effects, keyframes, advanced transforms/crop, text/caption burn-in, GPU/proxy/cloud rendering, AI, and a complete multi-layer visual compositor are unsupported. Their presence causes `UNSUPPORTED_TIMELINE_FEATURE`; simultaneous visual clips across tracks cause `UNSUPPORTED_VISUAL_OVERLAP`. Touching visual edges are valid and audio overlap is mixed.

## RenderPlan and compilation

The backend compiles the persisted timeline and database MediaAssets into an immutable RenderPlan snapshot keyed by render ID, project ID, and timeline version. It contains normalized canvas/output settings plus visual/audio segments. Stored snapshots contain only storage-relative source/output references—never client paths, raw FFmpeg flags, frontend selection/history/recovery, or media bytes. Editing after job creation cannot alter the snapshot.

The FFmpeg compiler registers each source as a discrete argument, builds visual/audio filter graphs from validated numeric values, and returns an argument array. Video uses trim/setpts; images loop for their timeline duration; all visuals use scale/pad/fps/format and concat with generated black gaps. Audio uses atrim/asetpts, decomposed `atempo` chains, resampling, timeline delay, bounded padding, amix without automatic attenuation, then a 0.95 peak limiter to prevent severe clipping. Execution is `subprocess.Popen(args, shell=False)`.

## Job lifecycle and storage

`RenderJob` persists queued/running/succeeded/failed/cancelled status, monotonic progress, current step, safe errors, timing, preset, output metadata, and the normalized plan. `Base.metadata.create_all()` creates the table; Phase 4A still has no migration framework.

A single in-process daemon worker consumes jobs. It is intentionally not a distributed or durable production queue. Startup marks orphaned queued/running jobs failed/interrupted. Shutdown terminates only registered render processes. There is no automatic retry. FFmpeg writes `output.partial.mp4`, which is atomically renamed only after success; failure/cancellation removes partial output. Successful exports remain under `data/projects/{projectId}/exports/{renderId}/output.mp4`.

Progress comes from `-progress pipe:1 -nostats`, is finite, clamped, and monotonic. Running cancellation targets only the process registered to that render, terminates, waits briefly, then kills if required. Queued and repeated cancellation are safe.

## API and UI

Endpoints create/list/get/cancel jobs and download succeeded MP4 files. Create accepts only preset, optional safe filename metadata, and expected timeline version. Sources are resolved from the database and all resolved paths must remain under the storage root. Internal absolute paths and RenderPlan data are never returned.

The Export dialog shows project settings, saved/dirty validation, preset, state, progress, current step, cancel, and download. Dirty timelines cannot render. Polling uses one interval and stops at terminal state/unmount; the submitting state prevents duplicate starts.

## Security and limitations

Source/output containment uses resolved paths, preventing traversal and symlink escape. Downloads additionally require the final file to remain inside that job's project/export/render directory. Client filenames never determine output paths. No shell strings, user codecs, flags, absolute paths, or commands are accepted. Stderr is consumed into a bounded diagnostic buffer and is not returned or persisted. The local queue is process-bound: queued jobs are not automatically resumed after restart, concurrency is fixed at one, and startup refuses `WEB_CONCURRENCY` other than 1. HTTP range/seek support is not guaranteed in Phase 4A even though normal browser playback is verified. Phase 4B may introduce richer composition and operational controls, but is outside this phase.
