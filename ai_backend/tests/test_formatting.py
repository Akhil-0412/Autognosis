from formatting import FALLBACK_SUGGESTIONS, fault_codes, plain_text, supported_suggestions


def test_strips_markdown_the_ui_would_show_verbatim():
    raw = "## Likely cause\n**Ignition coil** is the *usual* suspect. Run `P0303` checks."
    assert plain_text(raw) == "Likely cause\nIgnition coil is the usual suspect. Run P0303 checks."


def test_dashes_become_commas_but_ranges_survive():
    assert plain_text("It is the coil — almost always.") == "It is the coil, almost always."
    assert plain_text("Expect 150 – 300 GBP") == "Expect 150, 300 GBP"
    assert plain_text("Every 5–60k miles") == "Every 5-60k miles"


def test_tables_flatten_to_lines_and_separator_rows_vanish():
    raw = "| Part | Cost |\n|---|---|\n| Coil | 80 |"
    assert plain_text(raw) == "Part: Cost\n\nCoil: 80"


def test_star_bullets_become_dash_bullets():
    assert plain_text("* Coil pack\n+ Spark plug") == "- Coil pack\n- Spark plug"


def test_suggestions_drop_actions_the_app_cannot_take():
    kept = supported_suggestions(
        ["Book a garage slot", "Explain code P0303", "Order a new coil", "Find nearby garages"]
    )
    assert kept[0] == "Explain code P0303"
    assert not any("Book" in s or "Order" in s or "nearby" in s for s in kept)


def test_suggestions_keep_recall_even_though_it_contains_call():
    assert "Check for recalls" in supported_suggestions(["Check for recalls", "Call the dealer"])


def test_suggestions_are_capped_deduplicated_and_padded():
    kept = supported_suggestions(["Is it safe?", "is it safe?", "A", "B", "C"])
    assert kept == ["Is it safe?", "A", "B"]
    padded = supported_suggestions([])
    assert padded == FALLBACK_SUGGESTIONS[:2]


def test_overlong_suggestions_are_dropped():
    long = "Explain in detail every single step of replacing the timing chain"
    assert long not in supported_suggestions([long])


def test_fault_codes_are_found_once_in_order_and_uppercased():
    assert fault_codes("got p0303 and P0171", "P0303 again, U0100") == ["P0303", "P0171", "U0100"]
    assert fault_codes("P9999 is not a real code") == []
