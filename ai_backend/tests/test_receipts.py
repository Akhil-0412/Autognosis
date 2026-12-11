import pytest

from receipts import UnreadableDocument, _iso_date, _to_miles, text_from_upload


def test_unitless_odometer_is_not_converted_even_if_the_model_says_km():
    assert _to_miles(88950, "km", "Mileage: 88,950") == 88950


def test_odometer_is_converted_when_the_receipt_is_in_km():
    assert _to_miles(143000, "km", "Kilometerstand: 143.000 km") == 88856


def test_impossible_odometer_readings_are_dropped():
    assert _to_miles(-5, None, "") is None
    assert _to_miles(9_000_000, "mi", "") is None


def test_dates_must_be_iso():
    assert _iso_date("2026-09-03") == "2026-09-03"
    assert _iso_date("03/09/2026") is None
    assert _iso_date(None) is None


def test_text_uploads_decode_and_images_are_refused():
    assert text_from_upload("r.txt", b"Oil change") == "Oil change"
    with pytest.raises(UnreadableDocument, match="PDF"):
        text_from_upload("r.png", bytes([0x89]) + b"PNG")
