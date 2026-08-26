from __future__ import annotations

import json
import os
from pathlib import Path, PurePosixPath
from typing import Any
from uuid import uuid4

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import Base, engine, get_db
from app.media_service import MAX_UPLOAD_BYTES, MEDIA_STORAGE_ROOT, upload_media_to_project
from app.models import MediaAsset, Project, ProjectTimeline
from app.schemas import ProjectCreate, ProjectUpdate, TimelinePutRequest, TimelineTrack

app = FastAPI(title="AI Video Editor API", version="0.1.0")
from fastapi.middleware.cors import CORSMiddleware

default_cors_origins = 'http://localhost:3000,http://127.0.0.1:3000'
cors_origins = [origin.strip() for origin in os.getenv('CORS_ORIGINS', default_cors_origins).split(',') if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)
Base.metadata.create_all(bind=engine)


def error_payload(code: str, message: str, current_version: int | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"error": {"code": code, "message": message}}
    if current_version is not None:
        payload["error"]["currentVersion"] = current_version
    return payload


def get_project_or_404(db: Session, project_id: str) -> Project:
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=error_payload("PROJECT_NOT_FOUND", "Project not found."),
        )
    return project


def media_asset_or_404(db: Session, project_id: str, media_id: str) -> MediaAsset:
    asset = db.get(MediaAsset, media_id)
    if asset is None or asset.project_id != project_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=error_payload("MEDIA_NOT_FOUND", "Media asset not found."),
        )
    return asset


def timeline_uses_media(db: Session, project_id: str, media_id: str) -> bool:
    timeline = db.get(ProjectTimeline, project_id)
    if timeline is None:
        return False
    try:
        payload = json.loads(timeline.tracks or '[]')
    except json.JSONDecodeError:
        return False

    for track in payload:
        for item in track.get('items', []):
            if item.get('mediaAssetId') == media_id:
                return True
    return False


@app.exception_handler(HTTPException)
async def http_exception_handler(_request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content=exc.detail)


@app.exception_handler(RequestValidationError)
async def request_validation_exception_handler(_request, exc: RequestValidationError) -> JSONResponse:
    errors = [
        {'type': error['type'], 'loc': list(error['loc']), 'msg': error['msg']}
        for error in exc.errors()
    ]
    return JSONResponse(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, content={'detail': errors})


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "api"}


@app.post("/api/projects", status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)) -> dict[str, Any]:
    for media_item in payload.media:
        media_path = PurePosixPath(media_item.path)
        if media_path.is_absolute() or ".." in media_path.parts:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=error_payload("INVALID_MEDIA_PATH", "Media path traversal is not allowed."),
            )

    project_id = str(uuid4())
    project = Project(
        id=project_id,
        name=payload.name,
        description=payload.description,
        aspect_ratio=payload.aspect_ratio,
        width=payload.width,
        height=payload.height,
        fps=payload.fps,
        duration=payload.duration,
        status=payload.status,
        timeline_version=0,
    )
    db.add(project)

    timeline = ProjectTimeline(
        project_id=project_id,
        schema_version=1,
        tracks='[]',
        settings='{}',
    )
    db.add(timeline)
    db.commit()
    db.refresh(project)

    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "aspect_ratio": project.aspect_ratio,
        "width": project.width,
        "height": project.height,
        "fps": project.fps,
        "duration": project.duration,
        "status": project.status,
        "timeline_version": project.timeline_version,
        "created_at": project.created_at.isoformat(),
        "updated_at": project.updated_at.isoformat(),
        "is_archived": project.is_archived,
    }


@app.get("/api/projects")
def list_projects(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    projects = db.execute(select(Project).where(Project.is_archived.is_(False))).scalars().all()
    return [
        {
            "id": project.id,
            "name": project.name,
            "description": project.description,
            "aspect_ratio": project.aspect_ratio,
            "width": project.width,
            "height": project.height,
            "fps": project.fps,
            "duration": project.duration,
            "status": project.status,
            "timeline_version": project.timeline_version,
            "created_at": project.created_at.isoformat(),
            "updated_at": project.updated_at.isoformat(),
            "is_archived": project.is_archived,
        }
        for project in projects
    ]


@app.get("/api/projects/{project_id}")
def get_project(project_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    project = get_project_or_404(db, project_id)
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "aspect_ratio": project.aspect_ratio,
        "width": project.width,
        "height": project.height,
        "fps": project.fps,
        "duration": project.duration,
        "status": project.status,
        "timeline_version": project.timeline_version,
        "created_at": project.created_at.isoformat(),
        "updated_at": project.updated_at.isoformat(),
        "is_archived": project.is_archived,
    }


@app.patch("/api/projects/{project_id}")
def update_project(project_id: str, payload: ProjectUpdate, db: Session = Depends(get_db)) -> dict[str, Any]:
    project = get_project_or_404(db, project_id)

    for field_name, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(project, field_name, value)

    db.commit()
    db.refresh(project)
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "aspect_ratio": project.aspect_ratio,
        "width": project.width,
        "height": project.height,
        "fps": project.fps,
        "duration": project.duration,
        "status": project.status,
        "timeline_version": project.timeline_version,
        "created_at": project.created_at.isoformat(),
        "updated_at": project.updated_at.isoformat(),
        "is_archived": project.is_archived,
    }


@app.delete("/api/projects/{project_id}")
def archive_project(project_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    project = get_project_or_404(db, project_id)

    project.is_archived = True
    project.status = "archived"
    db.commit()
    db.refresh(project)
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "aspect_ratio": project.aspect_ratio,
        "width": project.width,
        "height": project.height,
        "fps": project.fps,
        "duration": project.duration,
        "status": project.status,
        "timeline_version": project.timeline_version,
        "created_at": project.created_at.isoformat(),
        "updated_at": project.updated_at.isoformat(),
        "is_archived": project.is_archived,
    }


@app.get("/api/projects/{project_id}/timeline")
def get_timeline(project_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    get_project_or_404(db, project_id)

    timeline = db.get(ProjectTimeline, project_id)
    if timeline is None:
        timeline = ProjectTimeline(project_id=project_id, schema_version=1, tracks='[]', settings='{}')
        db.add(timeline)
        db.commit()

    return {
        "project_id": project_id,
        "schema_version": timeline.schema_version,
        "tracks": [TimelineTrack.model_validate(track).model_dump(mode='json', by_alias=True) for track in json.loads(timeline.tracks or '[]')],
        "settings": json.loads(timeline.settings or '{}'),
        "timeline_version": db.get(Project, project_id).timeline_version,
    }


@app.put("/api/projects/{project_id}/timeline")
def put_timeline(project_id: str, payload: TimelinePutRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    project = get_project_or_404(db, project_id)

    if project.timeline_version != payload.expected_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=error_payload(
                "TIMELINE_VERSION_CONFLICT",
                "Timeline was updated by another session.",
                current_version=project.timeline_version,
            ),
        )

    timeline = db.get(ProjectTimeline, project_id)
    if timeline is None:
        timeline = ProjectTimeline(project_id=project_id, schema_version=1, tracks='[]', settings='{}')
        db.add(timeline)

    timeline.schema_version = payload.schema_version
    timeline.tracks = json.dumps([item.model_dump(mode='json', by_alias=True) for item in payload.tracks], ensure_ascii=False)
    timeline.settings = json.dumps(payload.settings, ensure_ascii=False)

    project.timeline_version += 1
    db.commit()
    db.refresh(project)
    db.refresh(timeline)

    return {
        "project_id": project_id,
        "schema_version": timeline.schema_version,
        "tracks": json.loads(timeline.tracks or '[]'),
        "settings": json.loads(timeline.settings or '{}'),
        "timeline_version": project.timeline_version,
    }


@app.post("/api/projects/{project_id}/media", status_code=status.HTTP_201_CREATED)
def upload_media(project_id: str, file: UploadFile = File(...), db: Session = Depends(get_db)) -> dict[str, Any]:
    get_project_or_404(db, project_id)
    if file.filename is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=error_payload("MEDIA_TYPE_UNSUPPORTED", "File name is required."),
        )
    if '..' in PurePosixPath(file.filename).parts or file.filename.strip() in {'', '.', '..'}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=error_payload("MEDIA_TYPE_UNSUPPORTED", "Invalid filename."),
        )
    try:
        asset_payload = upload_media_to_project(project_id, file, file.filename)
    except ValueError as exc:
        if 'exceeds configured size limit' in str(exc):
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail=error_payload("MEDIA_FILE_TOO_LARGE", str(exc))) from exc
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=error_payload("MEDIA_TYPE_UNSUPPORTED", str(exc))) from exc
    except RuntimeError as exc:
        message = str(exc)
        if 'MEDIA_PROBE_FAILED' in message:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=error_payload("MEDIA_PROBE_FAILED", message)) from exc
        if 'MEDIA_STORAGE_ERROR' in message:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=error_payload("MEDIA_STORAGE_ERROR", message)) from exc
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=error_payload("MEDIA_TYPE_UNSUPPORTED", message)) from exc

    asset = MediaAsset(
        id=str(uuid4()),
        project_id=project_id,
        original_name=asset_payload['original_name'],
        stored_name=asset_payload['stored_name'],
        media_type=asset_payload['media_type'],
        mime_type=asset_payload['mime_type'],
        file_size=asset_payload['file_size'],
        relative_path=asset_payload['relative_path'],
        checksum_sha256=asset_payload['checksum_sha256'],
        width=asset_payload['width'],
        height=asset_payload['height'],
        duration=asset_payload['duration'],
        fps=asset_payload['fps'],
        video_codec=asset_payload['video_codec'],
        audio_codec=asset_payload['audio_codec'],
        sample_rate=asset_payload['sample_rate'],
        channels=asset_payload['channels'],
        thumbnail_path=asset_payload['thumbnail_path'],
        status=asset_payload['status'],
        error_message=asset_payload['error_message'],
    )
    db.add(asset)
    db.commit()
    db.refresh(asset)

    return {
        "id": asset.id,
        "project_id": asset.project_id,
        "original_name": asset.original_name,
        "stored_name": asset.stored_name,
        "media_type": asset.media_type,
        "mime_type": asset.mime_type,
        "file_size": asset.file_size,
        "relative_path": asset.relative_path,
        "checksum_sha256": asset.checksum_sha256,
        "width": asset.width,
        "height": asset.height,
        "duration": asset.duration,
        "fps": asset.fps,
        "video_codec": asset.video_codec,
        "audio_codec": asset.audio_codec,
        "sample_rate": asset.sample_rate,
        "channels": asset.channels,
        "thumbnail_path": asset.thumbnail_path,
        "status": asset.status,
        "error_message": asset.error_message,
        "created_at": asset.created_at.isoformat(),
        "updated_at": asset.updated_at.isoformat(),
    }


@app.get("/api/projects/{project_id}/media")
def list_media(project_id: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    get_project_or_404(db, project_id)
    assets = db.execute(select(MediaAsset).where(MediaAsset.project_id == project_id)).scalars().all()
    return [
        {
            "id": asset.id,
            "project_id": asset.project_id,
            "original_name": asset.original_name,
            "stored_name": asset.stored_name,
            "media_type": asset.media_type,
            "mime_type": asset.mime_type,
            "file_size": asset.file_size,
            "relative_path": asset.relative_path,
            "checksum_sha256": asset.checksum_sha256,
            "width": asset.width,
            "height": asset.height,
            "duration": asset.duration,
            "fps": asset.fps,
            "video_codec": asset.video_codec,
            "audio_codec": asset.audio_codec,
            "sample_rate": asset.sample_rate,
            "channels": asset.channels,
            "thumbnail_path": asset.thumbnail_path,
            "status": asset.status,
            "error_message": asset.error_message,
            "created_at": asset.created_at.isoformat(),
            "updated_at": asset.updated_at.isoformat(),
        }
        for asset in assets
    ]


@app.get("/api/projects/{project_id}/media/{media_id}")
def get_media(project_id: str, media_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    get_project_or_404(db, project_id)
    asset = media_asset_or_404(db, project_id, media_id)
    return {
        "id": asset.id,
        "project_id": asset.project_id,
        "original_name": asset.original_name,
        "stored_name": asset.stored_name,
        "media_type": asset.media_type,
        "mime_type": asset.mime_type,
        "file_size": asset.file_size,
        "relative_path": asset.relative_path,
        "checksum_sha256": asset.checksum_sha256,
        "width": asset.width,
        "height": asset.height,
        "duration": asset.duration,
        "fps": asset.fps,
        "video_codec": asset.video_codec,
        "audio_codec": asset.audio_codec,
        "sample_rate": asset.sample_rate,
        "channels": asset.channels,
        "thumbnail_path": asset.thumbnail_path,
        "status": asset.status,
        "error_message": asset.error_message,
        "created_at": asset.created_at.isoformat(),
        "updated_at": asset.updated_at.isoformat(),
    }


@app.delete("/api/projects/{project_id}/media/{media_id}")
def delete_media(project_id: str, media_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    get_project_or_404(db, project_id)
    asset = media_asset_or_404(db, project_id, media_id)
    if timeline_uses_media(db, project_id, media_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=error_payload("MEDIA_ASSET_IN_USE", "This media asset is used in the current timeline."),
        )

    file_path = MEDIA_STORAGE_ROOT / asset.relative_path
    if file_path.exists():
        file_path.unlink(missing_ok=True)
    if asset.thumbnail_path:
        thumbnail_path = MEDIA_STORAGE_ROOT / asset.thumbnail_path
        if thumbnail_path.exists():
            thumbnail_path.unlink(missing_ok=True)

    db.delete(asset)
    db.commit()
    return {"id": asset.id, "deleted": True, "status": "deleted"}


@app.get("/api/projects/{project_id}/media/{media_id}/file")
def get_media_file(project_id: str, media_id: str, db: Session = Depends(get_db)) -> FileResponse:
    get_project_or_404(db, project_id)
    asset = media_asset_or_404(db, project_id, media_id)
    file_path = MEDIA_STORAGE_ROOT / asset.relative_path
    if not file_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=error_payload("MEDIA_NOT_FOUND", "Stored media file is missing."))
    return FileResponse(str(file_path), media_type=asset.mime_type, filename=asset.original_name)


@app.get("/api/projects/{project_id}/media/{media_id}/thumbnail")
def get_media_thumbnail(project_id: str, media_id: str, db: Session = Depends(get_db)) -> FileResponse:
    get_project_or_404(db, project_id)
    asset = media_asset_or_404(db, project_id, media_id)
    if not asset.thumbnail_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=error_payload("MEDIA_NOT_FOUND", "Thumbnail is not available."))
    thumbnail_path = MEDIA_STORAGE_ROOT / asset.thumbnail_path
    if not thumbnail_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=error_payload("MEDIA_NOT_FOUND", "Thumbnail file is missing."))
    return FileResponse(str(thumbnail_path), media_type='image/jpeg', filename=f'{asset.id}.jpg')
