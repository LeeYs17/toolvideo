from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

from PIL import Image, ImageOps

from app.ffprobe import probe_media_file


MEDIA_STORAGE_ROOT = Path(os.getenv('MEDIA_STORAGE_ROOT', './data'))
MAX_UPLOAD_BYTES = int(os.getenv('MAX_UPLOAD_BYTES', str(250 * 1024 * 1024)))
ALLOWED_IMAGE_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'}
ALLOWED_VIDEO_EXTENSIONS = {'.mp4', '.mov', '.m4v', '.avi', '.mkv', '.webm'}
ALLOWED_AUDIO_EXTENSIONS = {'.mp3', '.wav', '.aac', '.m4a', '.ogg'}


def _safe_file_name(filename: str | None) -> str:
    if not filename:
        raise ValueError('Filename is required.')
    cleaned = filename.replace('\\', '/').split('/')[-1]
    if cleaned in {'', '.', '..'}:
        raise ValueError('Invalid filename.')
    if '..' in cleaned or cleaned.startswith('/'):
        raise ValueError('Invalid filename.')
    return cleaned


def _storage_root_for_project(project_id: str) -> Path:
    root = MEDIA_STORAGE_ROOT / 'projects' / project_id
    (root / 'media').mkdir(parents=True, exist_ok=True)
    (root / 'thumbnails').mkdir(parents=True, exist_ok=True)
    (root / 'proxies').mkdir(parents=True, exist_ok=True)
    (root / 'exports').mkdir(parents=True, exist_ok=True)
    return root


def _compute_sha256(file_path: Path) -> str:
    digest = hashlib.sha256()
    with file_path.open('rb') as handle:
        for chunk in iter(lambda: handle.read(65536), b''):
            digest.update(chunk)
    return digest.hexdigest()


def _iso_now() -> datetime:
    return datetime.now(timezone.utc)


def _detect_media_type_from_suffix(filename: str, inferred_type: str | None = None) -> str:
    if inferred_type in {'video', 'audio', 'image'}:
        return inferred_type
    suffix = Path(filename).suffix.lower()
    if suffix in ALLOWED_VIDEO_EXTENSIONS:
        return 'video'
    if suffix in ALLOWED_AUDIO_EXTENSIONS:
        return 'audio'
    if suffix in ALLOWED_IMAGE_EXTENSIONS:
        return 'image'
    return 'image'


def _generate_unique_stored_name(original_name: str) -> str:
    ext = Path(original_name).suffix.lower()
    return f'{uuid4().hex}{ext}'


def _make_thumbnail_for_image(input_path: Path, output_path: Path) -> None:
    with Image.open(input_path) as image:
        image = ImageOps.exif_transpose(image)
        image = image.convert('RGB')
        image.thumbnail((480, 480))
        image.save(output_path, format='JPEG', quality=82)


def _make_thumbnail_for_video(input_path: Path, output_path: Path) -> None:
    ffmpeg = os.getenv('FFMPEG_PATH') or shutil.which('ffmpeg')
    if not ffmpeg:
        raise RuntimeError('ffmpeg was not found in PATH')
    command = [
        ffmpeg,
        '-v',
        'error',
        '-y',
        '-i',
        str(input_path),
        '-frames:v',
        '1',
        '-vf',
        'scale=480:trunc(ow/a/2)*2',
        str(output_path),
    ]
    subprocess.run(command, capture_output=True, text=True, timeout=30, check=False)
    if not output_path.exists():
        raise RuntimeError('ffmpeg thumbnail generation did not create output')


def _make_placeholder_audio_thumbnail(output_path: Path) -> None:
    placeholder = Image.new('RGB', (480, 270), (38, 38, 38))
    try:
        from PIL import ImageDraw, ImageFont
        draw = ImageDraw.Draw(placeholder)
        draw.rounded_rectangle((120, 90, 360, 180), radius=18, fill=(96, 165, 250))
        draw.polygon([(200, 110), (200, 160), (270, 135)], fill=(255, 255, 255))
        draw.text((155, 190), 'AUDIO', fill=(200, 220, 255))
        placeholder.save(output_path, format='JPEG', quality=80)
    except Exception:
        placeholder.save(output_path, format='JPEG', quality=80)


def generate_thumbnail_for_asset(asset_path: Path, media_type: str, asset_id: str, project_id: str) -> str | None:
    root = _storage_root_for_project(project_id)
    thumbnail_dir = root / 'thumbnails'
    output_path = thumbnail_dir / f'{asset_id}.jpg'
    try:
        if media_type == 'video':
            _make_thumbnail_for_video(asset_path, output_path)
        elif media_type == 'image':
            _make_thumbnail_for_image(asset_path, output_path)
        else:
            _make_placeholder_audio_thumbnail(output_path)
        return output_path.relative_to(MEDIA_STORAGE_ROOT).as_posix()
    except Exception:
        return None


def upload_media_to_project(project_id: str, uploaded_file: Any, original_name: str) -> dict[str, Any]:
    file_name = _safe_file_name(original_name)
    if uploaded_file is None:
        raise ValueError('No uploaded file.')

    file_data = uploaded_file.file.read()
    uploaded_file.file.seek(0)
    if len(file_data) == 0:
        raise ValueError('Uploaded file is empty.')
    if len(file_data) > MAX_UPLOAD_BYTES:
        raise ValueError('File exceeds configured size limit.')

    temp_dir = MEDIA_STORAGE_ROOT / 'temp'
    temp_dir.mkdir(parents=True, exist_ok=True)
    temp_path = temp_dir / f'{uuid4().hex}_{file_name}'
    temp_path.write_bytes(file_data)

    try:
        metadata = probe_media_file(temp_path)
    except Exception as exc:  # noqa: BLE001
        temp_path.unlink(missing_ok=True)
        raise RuntimeError(f'MEDIA_PROBE_FAILED: {exc}') from exc

    media_type = _detect_media_type_from_suffix(file_name, metadata.get('media_type'))
    project_root = _storage_root_for_project(project_id)
    stored_name = _generate_unique_stored_name(file_name)
    final_path = project_root / 'media' / stored_name

    if final_path.exists():
        temp_path.unlink(missing_ok=True)
        raise RuntimeError('Target storage path already exists.')

    try:
        shutil.move(str(temp_path), str(final_path))
    except Exception as exc:  # noqa: BLE001
        temp_path.unlink(missing_ok=True)
        raise RuntimeError(f'MEDIA_STORAGE_ERROR: {exc}') from exc

    sha256 = _compute_sha256(final_path)
    relative_path = final_path.relative_to(MEDIA_STORAGE_ROOT).as_posix()
    thumbnail_relative = generate_thumbnail_for_asset(final_path, media_type, final_path.stem, project_id)

    return {
        'original_name': file_name,
        'stored_name': stored_name,
        'media_type': media_type,
        'mime_type': metadata.get('mime_type', 'application/octet-stream'),
        'file_size': final_path.stat().st_size,
        'relative_path': relative_path,
        'checksum_sha256': sha256,
        'width': metadata.get('width'),
        'height': metadata.get('height'),
        'duration': metadata.get('duration'),
        'fps': metadata.get('fps'),
        'video_codec': metadata.get('video_codec'),
        'audio_codec': metadata.get('audio_codec'),
        'sample_rate': metadata.get('sample_rate'),
        'channels': metadata.get('channels'),
        'thumbnail_path': thumbnail_relative,
        'status': 'ready',
        'error_message': None,
        'created_at': _iso_now(),
        'updated_at': _iso_now(),
    }
