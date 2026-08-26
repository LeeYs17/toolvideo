import json

import pytest
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import ProjectTimeline

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get('/health')
    assert response.status_code == 200
    assert response.json() == {'status': 'ok', 'service': 'api'}


def test_create_project_success() -> None:
    response = client.post('/api/projects', json={
        'name': 'First Project',
        'description': 'demo',
        'aspect_ratio': '16:9',
        'width': 1920,
        'height': 1080,
        'fps': 30,
        'duration': 10,
        'status': 'draft',
        'media': [{'id': 'clip_1', 'path': 'assets/clip_1.mp4', 'kind': 'video', 'source': 'imported'}],
    })
    assert response.status_code == 201, response.text
    body = response.json()
    assert body['name'] == 'First Project'
    assert body['timeline_version'] == 0
    assert body['status'] == 'draft'


def test_project_has_valid_empty_timeline() -> None:
    project = client.post('/api/projects', json={'name': 'Timeline Project', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    timeline = client.get(f"/api/projects/{project['id']}/timeline")
    assert timeline.status_code == 200
    payload = timeline.json()
    assert payload['tracks'] == []
    assert payload['settings'] == {}
    assert payload['schema_version'] == 1


def test_list_and_get_project() -> None:
    created = client.post('/api/projects', json={'name': 'List Project', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    listed = client.get('/api/projects')
    assert listed.status_code == 200
    ids = {p['id'] for p in listed.json()}
    assert created['id'] in ids
    fetched = client.get(f"/api/projects/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json()['id'] == created['id']


def test_get_missing_project_returns_404() -> None:
    response = client.get('/api/projects/not-real-id')
    assert response.status_code == 404
    assert response.json()['error']['code'] == 'PROJECT_NOT_FOUND'


def test_update_project_and_archive() -> None:
    project = client.post('/api/projects', json={'name': 'Edit Me', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    updated = client.patch(f"/api/projects/{project['id']}", json={'name': 'Updated Name', 'status': 'ready'})
    assert updated.status_code == 200
    assert updated.json()['name'] == 'Updated Name'
    archived = client.delete(f"/api/projects/{project['id']}")
    assert archived.status_code == 200
    payload = archived.json()
    assert payload['status'] == 'archived'
    assert payload['is_archived'] is True


def test_save_valid_timeline() -> None:
    project = client.post('/api/projects', json={'name': 'Timeline Save', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    response = client.put(f"/api/projects/{project['id']}/timeline", json={
        'schema_version': 1,
        'tracks': [{
            'id': 'track_1',
            'type': 'video',
            'items': [{
                'id': 'item_1',
                'clipId': 'clip_1',
                'start': 0,
                'duration': 2,
                'in': 0,
                'out': 2,
                'sourceStart': 0,
                'sourceEnd': 2,
            }],
        }],
        'settings': {'timelineStart': 0, 'timelineEnd': 2},
        'expected_version': 0,
    })
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload['timeline_version'] == 1
    assert payload['tracks'][0]['items'][0]['id'] == 'item_1'
    assert payload['tracks'][0]['items'][0]['speed'] == 1


def test_phase_3a_timeline_without_speed_loads_with_default_and_preserves_fields() -> None:
    project = client.post('/api/projects', json={'name': 'Legacy Timeline', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    legacy_item = {
        'id': 'legacy_item', 'clipId': 'legacy_clip', 'mediaAssetId': 'legacy_media', 'mediaType': 'video',
        'timelineStart': 1, 'timelineEnd': 4, 'start': 1, 'duration': 3, 'in': 0.5, 'out': 3.5,
        'sourceStart': 0.5, 'sourceEnd': 3.5,
    }
    with SessionLocal() as db:
        timeline = db.get(ProjectTimeline, project['id'])
        assert timeline is not None
        timeline.tracks = json.dumps([{'id': 'legacy_track', 'type': 'video', 'items': [legacy_item]}])
        timeline.settings = json.dumps({'timelineStart': 0, 'timelineEnd': 4, 'legacySetting': 'kept'})
        db.commit()

    loaded = client.get(f"/api/projects/{project['id']}/timeline")
    assert loaded.status_code == 200, loaded.text
    item = loaded.json()['tracks'][0]['items'][0]
    assert item['speed'] == 1
    for key, value in legacy_item.items():
        assert item[key] == value
    assert loaded.json()['settings']['legacySetting'] == 'kept'


@pytest.mark.parametrize('speed_literal', ['0', '-1', 'NaN', 'Infinity'])
def test_invalid_clip_speed_rejected(speed_literal: str) -> None:
    project = client.post('/api/projects', json={'name': f'Invalid Speed {speed_literal}', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    body = f'''{{"schema_version":1,"tracks":[{{"id":"track","type":"video","items":[{{"id":"item","clipId":"clip","start":0,"duration":2,"in":0,"out":2,"speed":{speed_literal}}}]}}],"settings":{{}},"expected_version":0}}'''
    response = client.put(f"/api/projects/{project['id']}/timeline", content=body, headers={'content-type': 'application/json'})
    assert response.status_code == 422


@pytest.mark.parametrize('field,value', [
    ('timelineStart', -1), ('timelineEnd', float('inf')), ('sourceStart', -1), ('sourceEnd', float('nan')),
])
def test_invalid_timeline_and_source_bounds_rejected(field: str, value: float) -> None:
    project = client.post('/api/projects', json={'name': f'Invalid {field}', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    item = {'id': 'item', 'clipId': 'clip', 'start': 0, 'duration': 2, 'in': 0, 'out': 2, field: value}
    payload = {'schema_version': 1, 'tracks': [{'id': 'track', 'type': 'video', 'items': [item]}], 'settings': {}, 'expected_version': 0}
    response = client.put(f"/api/projects/{project['id']}/timeline", content=json.dumps(payload, allow_nan=True), headers={'content-type': 'application/json'})
    assert response.status_code == 422


def test_reversed_timeline_and_source_ranges_rejected() -> None:
    project = client.post('/api/projects', json={'name': 'Reversed Ranges', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    item = {'id': 'item', 'clipId': 'clip', 'start': 0, 'duration': 2, 'in': 0, 'out': 2, 'timelineStart': 3, 'timelineEnd': 2, 'sourceStart': 2, 'sourceEnd': 1}
    response = client.put(f"/api/projects/{project['id']}/timeline", json={'schema_version': 1, 'tracks': [{'id': 'track', 'type': 'video', 'items': [item]}], 'settings': {}, 'expected_version': 0})
    assert response.status_code == 422


def test_timeline_schema_rejected() -> None:
    project = client.post('/api/projects', json={'name': 'Bad Timeline', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    response = client.put(f"/api/projects/{project['id']}/timeline", json={
        'schema_version': 1,
        'tracks': [{
            'id': 'track_1',
            'type': 'bad_type',
            'items': []
        }],
        'settings': {},
        'expected_version': 0,
    })
    assert response.status_code == 422


def test_timeline_version_conflict() -> None:
    project = client.post('/api/projects', json={'name': 'Conflict', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    client.put(f"/api/projects/{project['id']}/timeline", json={
        'schema_version': 1,
        'tracks': [],
        'settings': {},
        'expected_version': 0,
    })
    failed = client.put(f"/api/projects/{project['id']}/timeline", json={
        'schema_version': 1,
        'tracks': [],
        'settings': {},
        'expected_version': 0,
    })
    assert failed.status_code == 409
    assert failed.json()['error']['code'] == 'TIMELINE_VERSION_CONFLICT'


def test_negative_duration_rejected() -> None:
    project = client.post('/api/projects', json={'name': 'Negative Duration', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    response = client.put(f"/api/projects/{project['id']}/timeline", json={
        'schema_version': 1,
        'tracks': [{
            'id': 'track_1',
            'type': 'video',
            'items': [{
                'id': 'item_1',
                'clipId': 'clip_1',
                'start': 0,
                'duration': -1,
                'in': 0,
                'out': 0,
            }],
        }],
        'settings': {},
        'expected_version': 0,
    })
    assert response.status_code == 422


def test_invalid_clip_window_rejected() -> None:
    project = client.post('/api/projects', json={'name': 'Invalid Window', 'width': 1280, 'height': 720, 'fps': 24, 'duration': 5}).json()
    response = client.put(f"/api/projects/{project['id']}/timeline", json={
        'schema_version': 1,
        'tracks': [{
            'id': 'track_1',
            'type': 'video',
            'items': [{
                'id': 'item_1',
                'clipId': 'clip_1',
                'start': 0,
                'duration': 2,
                'in': 2,
                'out': 1,
                'sourceStart': 5,
                'sourceEnd': 3,
            }],
        }],
        'settings': {'timelineStart': 0, 'timelineEnd': 2},
        'expected_version': 0,
    })
    assert response.status_code == 422


def test_path_traversal_rejected() -> None:
    response = client.post('/api/projects', json={
        'name': 'Traversal',
        'width': 1280,
        'height': 720,
        'fps': 24,
        'duration': 5,
        'media': [{'id': 'bad', 'path': '../evil.mp4', 'kind': 'video', 'source': 'imported'}],
    })
    assert response.status_code == 422
