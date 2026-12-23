import unicodedata

import pytest

from slugify import slugify


def modern(text, **kwargs):
    return slugify(text, allow_unicode=True, algorithm="modern", **kwargs)


def nfkc(text):
    return unicodedata.normalize("NFKC", text)


@pytest.mark.parametrize("text", ["हिन्दी भाषा", "தமிழ்", "مُحَمَّد", "שָׁלוֹם", "বাংলা ভাষা"])
def test_fair_words_of_the_issue_stay_whole(text):
    assert modern(text) == nfkc(text).replace(" ", "-")


def test_fair_istanbul():
    assert modern("İstanbul") == "i\u0307stanbul"


def test_fair_sinhala_without_joiner():
    text = "ජනාධිපතිවරයා පාර්ලිමේන්තුවට ගියේය"
    assert modern(text) == nfkc(text).replace(" ", "-")


def test_fair_sinhala_joiner_inside_word():
    assert modern("\u0dc1\u0dca\u200d\u0dbb\u0dd3 ලංකාව") == "\u0dc1\u0dca\u200d\u0dbb\u0dd3-ලංකාව"


def test_fair_mark_needs_a_kept_character_before_it():
    assert modern("\u094dक") == "क"
    assert modern("a \u0301 b") == "a-b"


def test_fair_punctuation_after_a_mark_is_a_separator():
    assert modern("हिन्दी, भाषा!") == nfkc("हिन्दी-भाषा")


def test_fair_other_characters_are_still_separators():
    assert modern("Hello, World_x!") == "hello-world-x"
    assert modern("影師嗎 / 你好") == "影師嗎-你好"


def test_fair_legacy_is_unchanged():
    assert slugify("हिन्दी भाषा", allow_unicode=True) == "ह-न-द-भ-ष"
    assert slugify("தமிழ்", allow_unicode=True, algorithm="legacy") == "தம-ழ"


def test_fair_custom_pattern_is_unchanged():
    assert modern("हिन्दी भाषा", regex_pattern=r"[\W_]+") == "ह-न-द-भ-ष"
