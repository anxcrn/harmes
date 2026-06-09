"""Outbound Matrix HTML must not carry raw HTML or dangerous link schemes.

Regression for the security advisory #42667: the ``markdown``-library render
path wrote ``md.convert()`` output straight into ``org.matrix.custom.html``
``formatted_body``, so raw inline HTML (``<img onerror=...>``, ``<script>``)
and ``javascript:`` / ``data:`` / ``vbscript:`` links survived into downstream
Matrix clients. The safe fallback renderer already escaped these; the library
path must match it.
"""

import pytest

from gateway.platforms.matrix import MatrixAdapter


def _render(text: str) -> str:
    # _markdown_to_html only needs the method table, not a configured adapter.
    adapter = object.__new__(MatrixAdapter)
    return adapter._markdown_to_html(text)


class TestMatrixRawHtmlEscaped:
    @pytest.mark.parametrize(
        "payload",
        [
            '<img src=x onerror="alert(1)">',
            "<script>alert(1)</script>",
            "<svg/onload=alert(1)>",
            '<iframe src="javascript:alert(1)"></iframe>',
            '<a href="javascript:alert(1)">x</a>',
            "<IMG SRC=x ONERROR=alert(1)>",
        ],
    )
    def test_raw_html_is_escaped_not_emitted_live(self, payload):
        out = _render(payload).lower()
        # No dangerous scheme survives anywhere.
        assert "javascript:" not in out
        # Raw tags must be escaped into entities, never emitted as live elements.
        for tag in ("<script", "<iframe", "<svg", "<img"):
            if tag in payload.lower():
                assert tag not in out, f"{tag} survived as a live tag: {out!r}"
        assert "&lt;" in out  # confirms the markup was escaped to text


class TestMatrixDangerousLinkSchemesStripped:
    @pytest.mark.parametrize(
        "payload",
        [
            "[click](javascript:alert(1))",
            "[x](JavaScript:alert(1))",
            "[x](  javascript:alert(1))",
            "[x](vbscript:msgbox(1))",
            "[x](data:text/html,<script>alert(1)</script>)",
            "![i](javascript:alert(1))",
        ],
    )
    def test_dangerous_schemes_blanked(self, payload):
        out = _render(payload).lower()
        assert "javascript:" not in out
        assert "vbscript:" not in out
        assert 'href="data:' not in out and 'src="data:' not in out


class TestMatrixLegitimateMarkdownPreserved:
    def test_formatting_survives(self):
        assert "<strong>bold</strong>" in _render("**bold**")
        assert "<em>italic</em>" in _render("_italic_")
        assert "<code>" in _render("`code`")
        assert '<a href="https://example.com">' in _render("[ok](https://example.com)")
        assert '<a href="mailto:a@b.com">' in _render("[m](mailto:a@b.com)")
        assert "<table>" in _render("| a | b |\n|---|---|\n| 1 | 2 |")
        # An autolink is still a real link.
        assert '<a href="https://example.com">' in _render("<https://example.com>")


class TestSanitizeMatrixHtmlUnit:
    def test_blanks_dangerous_href(self):
        assert (
            MatrixAdapter._sanitize_matrix_html('<a href="javascript:alert(1)">x</a>')
            == '<a href="">x</a>'
        )

    def test_preserves_safe_href(self):
        html = '<a href="https://ok.example">x</a>'
        assert MatrixAdapter._sanitize_matrix_html(html) == html

    def test_blanks_dangerous_src(self):
        assert (
            MatrixAdapter._sanitize_matrix_html('<img src="vbscript:x" />')
            == '<img src="" />'
        )
