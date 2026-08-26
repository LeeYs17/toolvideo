# Phase 3B Timeline Editing Core

## Scope

Phase 3B adds non-ripple editing for existing timeline tracks: move, compatible track transfer, start/end trim, split, delete, snapping, and same-track overlap rejection. It does not add undo/redo, ripple editing, multi-select, track creation/reordering, rendering, effects, or AI features.

## Domain commands

`apps/web/lib/timeline-editing.ts` contains DOM-free, immutable commands. Inputs and outputs use seconds:

- `moveClip` and `moveClipToTrack` preserve duration and clamp the start to zero.
- `trimClipStart` keeps the timeline end and advances `sourceStart` by `timelineDelta * speed`.
- `trimClipEnd` keeps the timeline start and maps its new endpoint to `sourceEnd`.
- `splitClip` requires a point strictly inside the clip and produces a new right-side ID.
- `deleteClip` removes only the timeline item and retains its track and media asset.
- `validateClipPlacement` and `findClipOverlaps` enforce track compatibility and no-overlap policy.
- `calculateSnapPoints` and `applySnap` implement zoom-independent snapping.

Commands return a discriminated result and stable error codes: `CLIP_NOT_FOUND`, `TRACK_NOT_FOUND`, `TRACK_TYPE_INCOMPATIBLE`, `INVALID_CLIP_RANGE`, `SOURCE_RANGE_EXCEEDED`, `CLIP_OVERLAP`, `SPLIT_OUTSIDE_CLIP`, and `CLIP_TOO_SHORT`.

## Coordinate model

Timeline state never stores pixels. Horizontal pointer movement is converted once with `deltaSeconds = deltaPixels / pixelsPerSecond`. Clip coordinates remain relative to the scrollable track content, so scroll and the fixed 80-pixel header are not subtracted during drag. Rendering converts seconds back to pixels.

## Pointer lifecycle and transient state

`editing-store.ts` owns operation, clip/track IDs, the original and candidate clip, pointer origin, hover track, snap guide, and invalid reason. Pointer down captures the pointer and stores the original clip. Pointer move calculates and validates a candidate without dirtying the persisted timeline. Pointer up commits only a valid result. Escape, pointer cancel, invalid drop, and unmount cleanup discard the candidate and restore idle state. Pointer capture is released when the operation ends.

## Track compatibility and overlap

Video and image clips may occupy schema `video` tracks; audio clips may occupy only `audio` tracks. Tracks are never created automatically. Overlap is rejected only within the target track. Clips on different tracks may overlap, and touching edges are allowed. Comparisons use a small epsilon to tolerate floating-point noise.

## Trim and split semantics

The minimum timeline duration is 0.1 seconds. For video/audio, trim and split map timeline deltas through the clip speed; `in/out` retain source bounds while `sourceStart/sourceEnd` identify the selected source window. Images change only timeline duration and do not invent media source bounds. Split selects the right clip, preserves total duration and media asset identity, and marks the timeline dirty.

## Snapping

Move and both trim edges can snap to zero, the playhead, other clip edges, and the timeline end. The active clip is excluded from clip-edge targets. The threshold is `8 / pixelsPerSecond` seconds, maintaining an eight-pixel feel at every zoom. Holding Alt disables snap for the current pointer move. The guide is transient and is never saved.

## Persistence and shortcuts

Only committed timeline tracks/settings enter the existing PUT payload. Editing-store fields never enter project JSON. `S` splits the selected clip, Delete/Backspace deletes it, and Escape cancels an active pointer edit. Shortcuts are ignored in inputs, textareas, selects, and contenteditable elements.

## Known limitations

There is no undo/redo, ripple edit, multi-select, keyboard nudge, copy/paste, waveform, thumbnail strip, transition/effect, autosave, or track management. Pointer editing acts on one clip at a time. Source speed defaults to 1 for older Phase 3A clips.
