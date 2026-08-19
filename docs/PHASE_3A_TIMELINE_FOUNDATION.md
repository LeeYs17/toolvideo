# Phase 3A: Timeline Foundation

## Scope

Phase 3A provides a real, read-only timeline foundation for the editor. It includes:

- Multiple visual tracks with clip layout.
- A seconds-based time ruler with major and minor ticks.
- Click-to-seek playhead control.
- Zoom in, zoom out, and fit-to-view.
- Horizontal and vertical timeline scrolling.
- Playback state, playback rate, and selection state in a transient Zustand store.
- Timeline-to-preview synchronization for the active video clip.

Timeline editing operations such as dragging, trimming, splitting, and reordering are intentionally not part of this phase. There are no controls for those unavailable operations.

## Coordinate System

Timeline time is represented as floating-point seconds. Pixel positions are derived at render time:

```text
pixelPosition = seconds * pixelsPerSecond
```

The default zoom is 50 pixels per second. Zoom is bounded from 10 to 500 pixels per second. The conversion helpers live in `apps/web/lib/timeline-time.ts` and are pure so they can be tested independently of React.

The timeline duration is calculated from the furthest `timelineEnd` across all track items, with 10% trailing padding. A project with no clips has a zero duration and renders the empty timeline state.

## Ruler and Scrolling

Ruler intervals are selected from predefined values between 0.1 seconds and 10 minutes. The selected interval targets a minimum pixel distance between labels so labels remain readable across zoom levels.

The track viewport owns horizontal scrolling. A `ResizeObserver` measures its actual width and is disconnected on unmount. The ruler receives the measured width and scroll offset so it generates enough ticks for both narrow and wide viewports without a fixed-width assumption. Track headers remain fixed while clip content scrolls.

Fit-to-view uses the same measured viewport width, subtracts the track header once, and clamps the calculated zoom to the supported range.

## Playback State

Playback state is separate from the persisted timeline store and is never written to project JSON. It contains:

- `currentTime`
- `isPlaying`
- `playbackRate`
- `selectedClipId`
- `selectedTrackId`
- `timelineDuration`

The editor shell advances playback with `requestAnimationFrame`, multiplying elapsed seconds by the selected playback rate. Playback stops at the timeline duration. The animation frame is cancelled when playback pauses or the component unmounts.

## Preview Synchronization

The active visual clip is resolved independently from audio clips. Explicit seeking updates preview media while paused, playback follows visual clip changes, and seeking into a visual gap clears the preview. Audio-only clips do not replace visual preview. For video clips, source time is calculated as:

```text
sourceTime = sourceStart + (currentTime - timelineStart)
```

Phase 3A assumes clip speed 1x and does not apply transitions, effects, or clip speed changes. The preview video is seeked only when the difference is greater than 50ms to avoid unnecessary media element writes. A paused seek never starts playback. Play, pause, and playback rate are forwarded to the active video element.

There is no multi-layer compositor. The first active visual clip in track order is used. Images currently share the visual/video track type; audio tracks are excluded from visual resolution.

Audio is supported only as a valid media asset, an audio timeline clip, and a standalone audio preview. Phase 3A does not provide a mixer, volume automation, waveform, audio effects, or composed audio rendering.

## Selection

Clip and track selection are transient UI state. Selecting an item does not mark the timeline dirty and does not alter the saved timeline payload. Clicking a clip selects it; clicking an empty timeline area clears clip selection.

## Performance Limits

The foundation uses ordinary DOM elements for tracks, clips, ruler ticks, and the playhead. It is intended for the current editor scale and does not virtualize clips. Very large timelines may require virtualization or canvas rendering in a later phase.

Playback updates are driven by one animation frame loop in the editor shell. The timeline itself remains declarative and derives positions from store state.

## Verification

The current verification targets are:

- Frontend typecheck: `npm --prefix apps/web run typecheck`
- Frontend tests: `npm --prefix apps/web run test -- --run`
- Backend tests: `python -m pytest tests/` from `services/api`
- Browser acceptance: Playwright against isolated `DATABASE_URL` and `MEDIA_STORAGE_ROOT` values

The utility, store, and component tests cover coordinate conversion, adaptive ruler ticks, resize behavior, header/scroll offsets, fit-to-view, empty selection clicks, duration handling, playback boundaries, preview resolution, cleanup, and invalid numeric inputs. Browser acceptance uses real MP4, WAV, and PNG fixtures and checks save/reload, preview changes, console errors, and failed network responses.

## Runtime Configuration

Backend persistence and media storage are configured with `DATABASE_URL` and `MEDIA_STORAGE_ROOT`. Because the default SQLite URL is relative to the process working directory, acceptance runs should use an absolute test URL and a dedicated storage root. `CORS_ORIGINS` allows a dedicated frontend test port. FFmpeg and FFprobe are resolved from `PATH` unless their optional override variables are provided. See `.env.example`.

Databases, generated fixtures, screenshots, and media created during acceptance are runtime artifacts and are not committed.

## Phase 3B Boundary

Phase 3B can add editing behavior on top of this foundation:

- Dragging clips and moving them between tracks.
- Trim handles and split operations.
- Undo/redo for timeline mutations.
- Snapping and collision rules.
- Persistent selection or richer property editing where required.
- Virtualization for large timelines.
