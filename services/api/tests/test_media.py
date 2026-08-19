import io

from PIL import Image

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def create_project() -> dict:
    return client.post(
        '/api/projects',
        json={'name': 'Media Project', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 10},
    ).json()


def test_upload_valid_image() -> None:
    project = create_project()
    png = b'\x89PNG\r\n\x1a\n' + b'\x00' * 20
    response = client.post(
        f"/api/projects/{project['id']}/media",
        files={'file': ('sample.png', io.BytesIO(png), 'image/png')},
    )
    assert response.status_code == 201, response.text
    payload = response.json()
    assert payload['media_type'] == 'image'
    assert payload['status'] == 'ready'
    assert payload['checksum_sha256']


def test_upload_valid_png_remains_image_when_ffprobe_is_available(tmp_path, monkeypatch) -> None:
    image_path = tmp_path / 'valid.png'
    Image.new('RGB', (640, 360), (45, 140, 255)).save(image_path, format='PNG')
    monkeypatch.setenv('FFPROBE_PATH', 'ffprobe')

    project = create_project()
    response = client.post(
        f"/api/projects/{project['id']}/media",
        files={'file': ('valid.png', image_path.read_bytes(), 'image/png')},
    )

    assert response.status_code == 201, response.text
    payload = response.json()
    assert payload['media_type'] == 'image'
    assert payload['width'] == 640
    assert payload['height'] == 360


def test_upload_rejects_path_traversal_name() -> None:
    project = create_project()
    response = client.post(
        f"/api/projects/{project['id']}/media",
        files={'file': ('../bad.png', io.BytesIO(b'fake'), 'image/png')},
    )
    assert response.status_code == 422


def test_project_not_found_for_media() -> None:
    response = client.get('/api/projects/not-real-id/media')
    assert response.status_code == 404
    assert response.json()['error']['code'] == 'PROJECT_NOT_FOUND'


def test_delete_unused_media() -> None:
    project = create_project()
    response = client.post(
        f"/api/projects/{project['id']}/media",
        files={'file': ('unused.png', io.BytesIO(b'\x89PNG\r\n\x1a\n'), 'image/png')},
    )
    media_id = response.json()['id']
    deleted = client.delete(f"/api/projects/{project['id']}/media/{media_id}")
    assert deleted.status_code == 200
