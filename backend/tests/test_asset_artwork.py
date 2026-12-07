"""Artwork is validated independently of physical asset and behavior data."""
import base64
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.artwork import ARTWORK_KEYS, validate_artwork_image
from app.canvas.router import _asset_to_response
from app.schemas import AssetCreate, AssetUpdate
from app.canvas.router import router
from app.auth.middleware import get_current_user


def png():
    ok, pixels = cv2.imencode('.png', np.zeros((4, 6, 4), dtype=np.uint8))
    assert ok
    return 'data:image/png;base64,' + base64.b64encode(pixels.tobytes()).decode()


def test_artwork_edit_does_not_send_geometry_or_behavior_changes():
    update = AssetUpdate(Asset_ArtworkKey='folding-chair', Asset_ArtworkImage=png())
    assert set(update.model_dump(exclude_unset=True)) == {'Asset_ArtworkKey', 'Asset_ArtworkImage'}


def test_pixels_round_trip_and_response_keeps_catalog_reference():
    image = validate_artwork_image(png())
    asset = SimpleNamespace(Asset_ID=45, Asset_Name='Custom desk', Asset_Category='Structures',
        Asset_Width=2, Asset_Length=0.6, Asset_Color='#AAAAAA', Asset_IsPro=False,
        Asset_ArtworkKey='registration-desk', Asset_ArtworkImage=image,
        Asset_BehaviorRules='{"type":"queue","zone":"registration"}',
        Asset_Constraints=None, Asset_CreatedBy=1, Asset_CreatedAt=None)
    response = _asset_to_response(asset)
    assert response['Asset_ArtworkImage'] == image
    assert response['Asset_ArtworkKey'] == 'registration-desk'
    assert response['Asset_Width'] == 2
    assert response['Asset_BehaviorRules'] == asset.Asset_BehaviorRules


@pytest.mark.parametrize('value', ['data:image/svg+xml;base64,PHN2Zz4=',
    'https://example.com/chair.png', 'data:image/png;base64,!!!!',
    'data:image/png;base64,' + base64.b64encode(b'not a PNG').decode()])
def test_invalid_or_executable_uploads_are_rejected(value):
    with pytest.raises(ValidationError):
        AssetUpdate(Asset_ArtworkImage=value)


def test_oversized_dimensions_rejected_before_decoding():
    header = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR' + (50000).to_bytes(4, 'big') * 2
    with pytest.raises(ValueError, match='2048'):
        validate_artwork_image('data:image/png;base64,' + base64.b64encode(header).decode())


def test_unknown_keys_are_rejected_and_custom_artwork_can_be_removed():
    with pytest.raises(ValidationError):
        AssetUpdate(Asset_ArtworkKey='unknown')
    assert AssetUpdate(Asset_ArtworkImage=None).model_dump(exclude_unset=True) == {'Asset_ArtworkImage': None}
    assert len(ARTWORK_KEYS) == 17


def test_old_create_payloads_remain_valid():
    asset = AssetCreate(Asset_Name='Desk', Asset_Category='Structures', Asset_Width=2, Asset_Length=0.6)
    assert asset.Asset_ArtworkKey is None and asset.Asset_ArtworkImage is None
    assert json.loads(asset.Asset_BehaviorRules) == {"type": "barrier"}
    legacy = AssetCreate(Asset_Name='Desk', Asset_Category='Structures', Asset_Width=2,
                         Asset_Length=0.6, Asset_BehaviorRules=None)
    assert legacy.Asset_BehaviorRules is None


def svg(xml):
    return 'data:image/svg+xml;base64,' + base64.b64encode(xml.encode('utf8')).decode()


def test_svg_keeps_vectors_normalizes_styles_and_removes_editor_metadata():
    import xml.etree.ElementTree as ET
    original = svg('''<svg xmlns="http://www.w3.org/2000/svg" xmlns:editor="urn:editor" viewBox="0 0 100 50">
      <metadata><editor:document>Private editor data</editor:document></metadata>
      <style>.seat {fill:#334455} #chosen {stroke:#abcdef;stroke-width:2}</style>
      <defs><linearGradient id="shade"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#112233"/></linearGradient></defs>
      <rect id="chosen" class="seat" width="100" height="50" style="fill:url(#shade)"/>
      <text x="2" y="20">Café</text></svg>''')
    image = validate_artwork_image(original)
    raw = base64.b64decode(image.split(',')[1])
    document = ET.fromstring(raw)
    assert document.get('viewBox') == '0 0 100 50'
    assert float(document.get('width')) / float(document.get('height')) == 2
    rect = document.find('{http://www.w3.org/2000/svg}rect')
    assert rect.get('fill') == 'url(#shade)' and rect.get('stroke') == '#abcdef'
    assert b'Private editor data' not in raw and b'<style' not in raw
    assert document.find('{http://www.w3.org/2000/svg}text').text == 'Café'
    assert validate_artwork_image(image) == image
    assert AssetCreate(Asset_Name='Vector desk', Asset_Category='Furniture & Seating', Asset_Width=2,
        Asset_Length=1, Asset_ArtworkImage=image).Asset_ArtworkImage == image


@pytest.mark.parametrize('content', [
    '<script>alert(1)</script>', '<rect onload="alert(1)"/>',
    '<foreignObject><div>HTML</div></foreignObject>', '<animate attributeName="fill"/>',
    '<image href="https://example.com/image.png"/>', '<use href="https://example.com/file.svg#shape"/>',
    '<rect fill="url(https://example.com/file.svg#gradient)"/>',
    '<rect style="fill:u\\72l(https://example.com/file.svg)"/>',
    '<style>@import "https://example.com/style.css";</style>',
    '<style>.seat {fill:url(//example.com/color)}</style>',
    '<filter id="f"><feImage href="https://example.com/x.png"/></filter>',
    '<rect filter="url(https://example.com/f.svg#f)"/>',
    '<g xml:base="https://example.com/"><use href="#shape"/></g>',
    '<g id="loop"><use href="#loop"/></g>',
])
def test_svg_active_external_and_recursive_content_is_rejected(content):
    with pytest.raises(ValidationError):
        AssetUpdate(Asset_ArtworkImage=svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">{content}</svg>'))


def test_svg_internal_references_and_numeric_dimensions_are_supported():
    image = validate_artwork_image(svg('<svg width="10cm" height="5cm" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><symbol id="shape" viewBox="0 0 10 10"><path d="M0 0L10 0L5 5Z"/></symbol></defs><use xlink:href="#shape"/></svg>'))
    assert b'href="#shape"' in base64.b64decode(image.split(',')[1])


def test_svg_filter_effects_round_trip_without_external_references():
    image = validate_artwork_image(svg('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">
      <defs>
        <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="2" dy="2" stdDeviation="1.5" flood-color="#000000" flood-opacity="0.3"/>
        </filter>
        <filter id="glow"><feGaussianBlur in="SourceAlpha" stdDeviation="2" result="blur"/>
          <feOffset dx="1" dy="1" in="blur"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge></filter>
      </defs>
      <rect width="100" height="50" fill="#CCCCCC" filter="url(#shadow)"/>
      <circle cx="20" cy="20" r="8" fill="#334455" filter="url(#glow)"/>
    </svg>'''))
    raw = base64.b64decode(image.split(',')[1])
    assert b'feDropShadow' in raw and b'feGaussianBlur' in raw and b'feMergeNode' in raw
    assert b'filter="url(#shadow)"' in raw and b'stdDeviation="1.5"' in raw
    assert validate_artwork_image(image) == image


def test_svg_styles_have_a_bounded_cost():
    styles = ''.join(f'.shape{n} {{fill:#445566}}' for n in range(513))
    with pytest.raises(ValueError, match='too many style rules'):
        validate_artwork_image(svg(f'<svg viewBox="0 0 10 10"><style>{styles}</style></svg>'))


@pytest.mark.parametrize('xml', [
    '<!DOCTYPE svg [<!ENTITY x "boom">]><svg viewBox="0 0 10 10">&x;</svg>',
    '<svg viewBox="0 0 -10 20"/>', '<svg viewBox="0 0 NaN 20"/>',
    '<svg viewBox="0 0 10 20"><g id="same"/><g id="same"/></svg>',
    '<svg viewBox="0 0 10 20"><use href="#missing"/></svg>',
    '<svg viewBox="0 0 10 20">' + '<g>' * 65 + '</g>' * 65 + '</svg>',
    '<svg viewBox="0 0 10 20">' + ' ' * (1024 * 1024) + '</svg>',
], ids=['entities', 'negative-viewbox', 'nan-viewbox', 'duplicate-id', 'missing-reference', 'too-deep', 'too-large'])
def test_invalid_or_excessive_svg_is_rejected(xml):
    with pytest.raises(ValueError):
        validate_artwork_image(svg(xml))


@pytest.mark.parametrize('payload', [
    {'Asset_Width': 0}, {'Asset_Length': float('inf')}, {'Asset_Name': '   '},
    {'Asset_Name': None}, {'Asset_Category': 'X' * 101},
    {'Asset_BehaviorRules': '{"seats":1.5}'}, {'Asset_BehaviorRules': '{"seats":100}'},
    {'Asset_BehaviorRules': '{"seat_radius":0}'}, {'Asset_BehaviorRules': '{"service_s":121}'},
    {'Asset_BehaviorRules': '{"dwell_s":2}'}, {'Asset_Constraints': '[]'},
    {'Asset_BehaviorRules': '{"other":NaN}'},
])
def test_invalid_asset_configuration_cannot_be_saved(payload):
    with pytest.raises(ValidationError):
        AssetUpdate(**payload)


def test_asset_configuration_is_preserved_with_uploaded_svg():
    asset = AssetCreate(Asset_Name='  Custom table  ', Asset_Category='Furniture & Seating',
        Asset_Width=2, Asset_Length=1.2, Asset_IsPro=True,
        Asset_ArtworkImage=svg('<svg viewBox="0 0 100 60"><rect width="100" height="60"/></svg>'),
        Asset_BehaviorRules='{"type":"seating","seats":8,"seat_radius":0.55,"custom":"preserved"}',
        Asset_Constraints='{"notes":"Use beside the stage"}')
    assert asset.Asset_Name == 'Custom table'
    assert json.loads(asset.Asset_BehaviorRules)['custom'] == 'preserved'
    assert json.loads(asset.Asset_Constraints)['notes'] == 'Use beside the stage'


@pytest.mark.parametrize('rules', [
    '{"type":"queue","zone":"stage"}',
    '{"type":"queue"}',
    '{"type":"dwell","zone":"food"}',
    '{"type":"attract","zone":"booth"}',
    '{"type":"seating","seats":0}',
    '{"type":"barrier","seats":3}',
    '{"type":"barrier","service_s":10}',
    '{"type":"queue","zone":"food","dwell_s":120}',
    '{"type":"attract","zone":"stage","seats":4}',
    '{"type":"vendor stall"}',
])
def test_admin_cannot_save_a_role_the_simulator_would_ignore(rules):
    with pytest.raises(ValidationError):
        AssetUpdate(Asset_BehaviorRules=rules)


def test_prepare_upload_is_admin_only_and_reports_unsafe_content_without_echoing_it():
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(User_Type='admin', User_ID=1)
    client = TestClient(app)
    image = svg('<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>')
    response = client.post('/canvas/artwork', json={'Asset_ArtworkImage': image})
    assert response.status_code == 200
    assert response.json()['Asset_ArtworkImage'] == validate_artwork_image(image)
    unsafe = svg('<svg viewBox="0 0 10 10" onload="SECRET_PAYLOAD"/>')
    response = client.post('/canvas/artwork', json={'Asset_ArtworkImage': unsafe})
    assert response.status_code == 400 and 'event handlers' in response.json()['detail']
    assert 'SECRET_PAYLOAD' not in response.text and unsafe not in response.text
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(User_Type='planner', User_ID=2)
    assert client.post('/canvas/artwork', json={'Asset_ArtworkImage': image}).status_code == 403


@pytest.mark.parametrize('key', [
    'dynamic-round-table',
    'dynamic-rectangular-table',
    'dynamic-square-table',
    'dynamic-oval-table',
])
def test_dynamic_asset_artwork_keys_are_accepted(key):
    updated = AssetUpdate(Asset_ArtworkKey=key)
    assert updated.Asset_ArtworkKey == key
