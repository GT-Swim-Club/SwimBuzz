"""Breaks between events in a meet packet's order of events. Needs no PDFs."""

import pytest

from pdf_parsers.packet_parse import _fold_breaks, _parse_break, _parse_order_page_lines


@pytest.mark.parametrize(
    ("text", "minutes"),
    [
        ("10 Minute Break", 10),
        ("15-min. break", 15),
        ("— 5 MIN BREAK —", 5),
        ("Break (10 minutes)", 10),
        ("10 Minute Intermission", 10),
        ("10minutebreak", 10),
        ("50 Breaststroke", None),
        ("There will be a 10 minute break", None),
        ("Break", None),
    ],
)
def test_break_rows(text, minutes):
    assert _parse_break(text) == ({"break": minutes} if minutes else None)


def test_break_goes_with_the_event_before_it():
    lines = ["Order of Events", "Women Event Men", "1 200 Medley Relay 2", "10 Minute Break", "3 200 Freestyle 4"]
    assert _fold_breaks(_parse_order_page_lines(lines)) == [
        {
            "label": "Order of Events",
            "rows": [
                {"women": 1, "event": "200 Medley Relay", "men": 2, "breakMinutes": 10},
                {"women": 3, "event": "200 Freestyle", "men": 4},
            ],
        }
    ]


def test_breaks_with_nothing_to_separate_are_dropped():
    event = {"women": 1, "event": "200 Freestyle", "men": 2}
    sessions = [{"label": "Day 1", "rows": [{"break": 5}, dict(event), {"break": 10}]}, {"label": "Day 2", "rows": [{"break": 5}]}]
    assert _fold_breaks(sessions) == [{"label": "Day 1", "rows": [event]}]
