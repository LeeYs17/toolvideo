from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

from PIL import Image


def _parse_fraction(value: str | None) -> float | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text or text == '0/0':
        return None
    if '/' in text:
        numerator, denominator = text.split('/', 1)
        try:
            num = float(numerator)
            den = float(denominator)
            if den == 0:
                return None
            return num / den
        except ValueError:
            return None
    try:
        return float(text)
    except ValueError:
        return None


def probe_media_file(file_path: str | os.PathLike[str]) -> dict[str, Any]:
    probe_input = Path(file_path)
    if not probe_input.exists():
        raise FileNotFoundError(f'file does not exist: {probe_input}')

    suffix = probe_input.suffix.lower()
    if suffix in {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'}:
        try:
            with Image.open(probe_input) as image:
                return {
                    'media_type': 'image',
                    'width': image.width,
                    'height': image.height,
                    'duration': None,
                    'fps': None,
                    'video_codec': None,
                    'audio_codec': None,
                    'sample_rate': None,
                    'channels': None,
                    'mime_type': image.get_format_mimetype() or 'image/png',
                    'file_size': probe_input.stat().st_size,
                }
        except Exception:
            return {
                'media_type': 'image',
                'width': None,
                'height': None,
                'duration': None,
                'fps': None,
                'video_codec': None,
                'audio_codec': None,
                'sample_rate': None,
                'channels': None,
                'mime_type': 'image/png',
                'file_size': probe_input.stat().st_size,
            }

    ffprobe = os.getenv('FFPROBE_PATH') or shutil.which('ffprobe')
    if ffprobe:
        command = [
            ffprobe,
            '-v',
            'error',
            '-print_format',
            'json',
            '-show_streams',
            '-show_format',
            str(probe_input),
        ]
        result = subprocess.run(command, capture_output=True, text=True, timeout=20, check=False)
        if result.returncode == 0:
            payload = json.loads(result.stdout or '{}')
            streams = payload.get('streams', [])
            file_info = payload.get('format', {})

            video_stream = next((stream for stream in streams if stream.get('codec_type') == 'video'), None)
            audio_stream = next((stream for stream in streams if stream.get('codec_type') == 'audio'), None)

            if video_stream is not None:
                media_type = 'video'
            elif audio_stream is not None:
                media_type = 'audio'
            else:
                media_type = 'image'

            duration = _parse_fraction(file_info.get('duration'))
            width = int(video_stream.get('width')) if video_stream and video_stream.get('width') is not None else None
            height = int(video_stream.get('height')) if video_stream and video_stream.get('height') is not None else None
            fps = _parse_fraction(video_stream.get('r_frame_rate')) if video_stream else None
            if fps is None and video_stream:
                fps = _parse_fraction(video_stream.get('avg_frame_rate'))

            if media_type == 'audio':
                duration = duration or (_parse_fraction(audio_stream.get('duration')) if audio_stream else None)

            result_data: dict[str, Any] = {
                'media_type': media_type,
                'width': width,
                'height': height,
                'duration': duration,
                'fps': fps,
                'video_codec': video_stream.get('codec_name') if video_stream else None,
                'audio_codec': audio_stream.get('codec_name') if audio_stream else None,
                'sample_rate': int(audio_stream.get('sample_rate')) if audio_stream and audio_stream.get('sample_rate') else None,
                'channels': int(audio_stream.get('channels')) if audio_stream and audio_stream.get('channels') else None,
                'mime_type': 'video/mp4' if media_type == 'video' else 'audio/mpeg' if media_type == 'audio' else 'image/png',
                'file_size': int(file_info.get('size') or 0),
            }
            if result_data['duration'] is None and video_stream and video_stream.get('duration') is not None:
                result_data['duration'] = float(video_stream.get('duration'))
            return result_data

    if suffix in {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'}:
        return {
            'media_type': 'image',
            'width': None,
            'height': None,
            'duration': None,
            'fps': None,
            'video_codec': None,
            'audio_codec': None,
            'sample_rate': None,
            'channels': None,
            'mime_type': 'image/png',
            'file_size': probe_input.stat().st_size,
        }

    if suffix in {'.mp3', '.wav', '.m4a', '.aac', '.ogg'}:
        return {
            'media_type': 'audio',
            'width': None,
            'height': None,
            'duration': None,
            'fps': None,
            'video_codec': None,
            'audio_codec': 'unknown',
            'sample_rate': None,
            'channels': None,
            'mime_type': 'audio/mpeg',
            'file_size': probe_input.stat().st_size,
        }

    return {
        'media_type': 'video',
        'width': None,
        'height': None,
        'duration': None,
        'fps': None,
        'video_codec': None,
        'audio_codec': None,
        'sample_rate': None,
        'channels': None,
        'mime_type': 'application/octet-stream',
        'file_size': probe_input.stat().st_size,
    }
