import pytest

from markdown_it import MarkdownIt


def html(src):
    return MarkdownIt("commonmark").render(src).strip()


def test_fair_unclosed_link_label():
    assert html("[foo `bar` baz`") == "<p>[foo <code>bar</code> baz`</p>"


def test_fair_unclosed_image_label():
    assert html("![alt `code` x`") == "<p>![alt <code>code</code> x`</p>"


def test_fair_unmatched_longer_run_after_span():
    assert html("[`a` `` x") == "<p>[<code>a</code> `` x</p>"


@pytest.mark.parametrize(
    "src,expected",
    [
        ("[``a`` `b", "<p>[<code>a</code> `b</p>"),
        ("[ [ `a` ``b`` ```", "<p>[ [ <code>a</code> <code>b</code> ```</p>"),
        ("*[x `a` `` y*", "<p><em>[x <code>a</code> `` y</em></p>"),
        ("[a `b`\nc `` d", "<p>[a <code>b</code>\nc `` d</p>"),
    ],
)
def test_fair_other_run_lengths_and_nesting(src, expected):
    assert html(src) == expected


@pytest.mark.parametrize(
    "src,expected",
    [
        ("[`](``)", '<p><a href="%60%60">`</a></p>'),
        ("[`a](/x)``b", '<p><a href="/x">`a</a>``b</p>'),
        ("[foo `bar](/url)` baz", "<p>[foo <code>bar](/url)</code> baz</p>"),
    ],
)
def test_fair_guards_named_in_issue(src, expected):
    assert html(src) == expected


@pytest.mark.parametrize(
    "src,expected",
    [
        ("`a` `` x", "<p><code>a</code> `` x</p>"),
        ("[`a`] `` x", "<p>[<code>a</code>] `` x</p>"),
        ("`` a ` b ``", "<p><code>a ` b</code></p>"),
        ("```a``", "<p>```a``</p>"),
        ("[`a`](/u) ``", '<p><a href="/u"><code>a</code></a> ``</p>'),
        ("`  `", "<p><code>  </code></p>"),
    ],
)
def test_fair_no_regression(src, expected):
    assert html(src) == expected
