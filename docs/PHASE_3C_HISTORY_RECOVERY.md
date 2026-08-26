# Phase 3C Editing History and Recovery

Phase 3C adds frontend-only timeline history, internal copy/paste, duplicate, frame nudge, IndexedDB draft recovery, and unsaved-change protection. It does not add ripple editing, rendering/export, workers, AI, cloud sync, or automatic conflict merging.

## History and transactions

The history store keeps immutable whole-timeline snapshots in `past` and `future`, capped at 100 operations. Each pointerup move/track move/trim and each split, delete, paste, duplicate, add, or nudge creates one entry; pointer movement, canceled/invalid edits, selection, playback, seek, zoom, and scroll create none. A new edit after undo clears `future`. Full snapshots keep the implementation deterministic but may become expensive for very large timelines; a patch engine is intentionally deferred.

Loading or switching projects creates a new baseline and resets history and clipboard. Saving marks the current fingerprint as the saved revision without clearing history. Dirty state compares the current timeline fingerprint with that saved fingerprint, so undoing back to the saved revision becomes clean. Undo/redo never changes the server timeline version until the user saves.

## Clipboard and nudge

The clipboard is internal transient state. Copy retains the clip template and source track for the current project. Paste uses the selected compatible track or source track, prefers the playhead, then advances to the end of overlapping clips until placement is valid. Duplicate uses the source clip end and the same next-placement policy. Both create a new ID, preserve `mediaAssetId`, select the new clip, and never create tracks.

ArrowLeft/ArrowRight nudge by one frame (`1 / project FPS`), with a 0.1-second fallback for invalid FPS. Shift uses ten frames. Nudge clamps at zero, uses the Phase 3B overlap validation, does not snap, and each keydown is one history entry; coalescing is not implemented.

## Recovery and conflicts

Dirty timelines are debounced for 1.2 seconds into project-scoped IndexedDB records. A record contains format version, project ID, schema/server timeline versions, timeline-only data, saved fingerprint, and timestamp. It excludes media binaries, history, clipboard, playback, selection, zoom, scroll, and editing candidates. Storage/quota/corruption errors are ignored safely. Successful server save deletes the draft.

Recovery is never automatic. Opening a project with a valid, schema-compatible draft that differs from the server shows restore/discard choices and server-version information. Corrupt, cross-project, incompatible-schema, and identical records are ignored. A stale server version is labeled as a conflict; restoring keeps the current server version so the normal `expected_version` check still governs saving. No automatic merge occurs. Concurrent tabs use an explicit last-write-wins draft policy; the draft is still never applied without confirmation.

The debounce closure captures its project ID and timeline, and cleanup cancels it on another edit, project switch, or unmount. IndexedDB read/write transactions for the same store are ordered; a successful save deletes recovery only after the server accepts the timeline, so an earlier pending write cannot recreate a deleted draft. Failed and conflicting saves leave the local timeline, history, dirty state, and recovery intact.

## Unsaved protection

Dirty state registers `beforeunload` and removes it when clean/unmounted. In-app project switching shows Save, Discard, and Cancel. Save must succeed before switching; discard removes local recovery and reloads the server timeline.

Shortcuts are Ctrl/Meta+Z undo, Ctrl/Meta+Y or Ctrl/Meta+Shift+Z redo, Ctrl/Meta+C/V copy/paste, Ctrl/Meta+D duplicate, arrows nudge, and the Phase 3B split/delete/Escape shortcuts. Editing shortcuts are ignored in form/contenteditable controls; nudge is disabled during pointer editing.

The next phase may address higher-scale history storage or render/export, but neither is part of Phase 3C.
