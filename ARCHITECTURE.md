# AI Video Editor Architecture

## 1. Repository survey

The repository started empty. This project is therefore initialized as a greenfield monorepo with explicit module boundaries and a phased delivery plan.

## 2. Architectural goals

- Frontend: Next.js + TypeScript + Tailwind CSS + shadcn-inspired UI primitives
- Backend: FastAPI with Pydantic validation
- Video engine: FFmpeg and FFprobe wrappers with explicit argument arrays and no shell execution
- Desktop package: Tauri shell skeleton
- Persistence: SQLite-backed project store with JSON timeline snapshots and version metadata
- Rendering: background worker with WebSocket progress updates
- AI engine: schema-only layer that produces `EditPlan` JSON objects, not raw shell commands

## 3. Constraints enforced

1. AI does not execute shell commands directly.
2. AI can only output `EditPlan` JSON following a strict schema.
3. Backend validates `EditPlan` before generating FFmpeg filter graphs.
4. Original media files are never modified or overwritten.
5. Every output is stored in its own output directory.
6. Project-level undo/redo is supported via command history and snapshot versions.
7. UI, API, video engine, and AI engine are separate modules.
8. No feature beyond the current phase is implemented.

## 4. Monorepo layout

- `apps/web`: Next.js editor shell UI
- `apps/desktop`: Tauri desktop packaging skeleton
- `packages/shared`: shared JSON schemas and validation helpers
- `packages/video-engine`: FFmpeg command builder and validation helpers
- `services/api`: FastAPI service, health endpoint, schema validation, project endpoints
- `services/ai-engine`: schema-only AI contract, not executable rendering logic

## 5. Project and timeline schema

Each project is versioned and stored as JSON:

```json
{
  "schemaVersion": 1,
  "projectId": "p_001",
  "name": "Demo",
  "createdAt": "2026-08-18T00:00:00Z",
  "updatedAt": "2026-08-18T00:00:00Z",
  "media": [
    {
      "id": "clip_01",
      "path": "/media/original/clip_01.mp4",
      "kind": "video",
      "source": "imported"
    }
  ],
  "timeline": {
    "tracks": [
      {
        "id": "track_01",
        "type": "video",
        "items": [
          {
            "id": "item_01",
            "clipId": "clip_01",
            "start": 0,
            "duration": 5,
            "in": 0,
            "out": 5
          }
        ]
      }
    ],
    "markers": []
  },
  "undoStack": [],
  "redoStack": []
}
```

The schema is defined in the shared TypeScript package and mirrored in the Python API models.

## 6. Execution model

- UI sends project changes to the API.
- API validates project JSON and `EditPlan`.
- Video engine converts the validated plan into an FFmpeg argument array.
- A worker thread or background process executes the render with output under a unique directory.
- A WebSocket emits progress like `queued`, `analyzing`, `rendering`, `complete`, `failed`.

## 7. Phase status

### Current phase

- Repo scaffold established
- Architecture and schema documented
- FastAPI health endpoint ready
- Editor shell UI created
- Shared schema and FFmpeg builder tests added

### Not implemented yet

- Render pipeline execution
- AI generation flow
- Real background worker orchestration
- Real DB migrations and project persistence beyond MVP structure
- Actual Tauri application logic

## 8. Validation and verification

The project uses a layered validation strategy:

- JSON schema and type checks at the shared package boundary
- Pydantic validation on API input
- FFmpeg builder guardrails against invalid clip references and unsupported filter values
- Unit tests for project schema, timeline handling, and command generation

## 9. Decision summary

This is a strict, phase-appropriate architecture intended for a safe and audit-friendly AI video editor. It prevents direct shell execution and maintains deterministic project state while separating concerns across modules.
