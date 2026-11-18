package com.econz.crm.common.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class HtmlSanitizerServiceTest {

    private HtmlSanitizerService sanitizer;

    @BeforeEach
    void setUp() {
        sanitizer = new HtmlSanitizerService();
    }

    @Test
    void testSanitizeCleanHtml() {
        String input = "<p>Hello <strong>World</strong>!</p>";
        String result = sanitizer.sanitize(input);
        assertTrue(result.contains("<p>Hello <strong>World</strong>!</p>"));
    }

    @Test
    void testSanitizeStripScriptTags() {
        String input = "<p>Clean</p><script>alert('xss')</script>";
        String result = sanitizer.sanitize(input);
        assertFalse(result.contains("<script>"));
        assertFalse(result.contains("alert('xss')"));
        assertTrue(result.contains("<p>Clean</p>"));
    }

    @Test
    void testSanitizeStripJavascriptUrls() {
        String input = "<a href=\"javascript:alert('xss')\">Click me</a>";
        String result = sanitizer.sanitize(input);
        assertFalse(result.contains("javascript:"));
    }

    @Test
    void testSanitizeStripEventHandlers() {
        String input = "<div onclick=\"malicious()\" onmouseover=\"bad()\">Content</div>";
        String result = sanitizer.sanitize(input);
        assertFalse(result.contains("onclick"));
        assertFalse(result.contains("onmouseover"));
        assertTrue(result.contains("Content"));
    }

    @Test
    void testSanitizePreserveTablesAndStyles() {
        String input = "<table style=\"border-collapse: collapse; width: 100%;\">" +
                "<thead><tr><th style=\"color: #333;\">Header</th></tr></thead>" +
                "<tbody><tr><td>Data</td></tr></tbody>" +
                "</table>";
        String result = sanitizer.sanitize(input);
        assertTrue(result.contains("<table"));
        assertTrue(result.contains("<thead"));
        assertTrue(result.contains("<tbody"));
        assertTrue(result.contains("<th"));
        assertTrue(result.contains("<td"));
        assertTrue(result.contains("Data"));
    }

    @Test
    void testSanitizePreserveInlineDataImages() {
        String input = "<p><img src=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==\" alt=\"Dot\" /></p>";
        String result = sanitizer.sanitize(input);
        assertTrue(result.contains("data:image/png;base64,"));
    }

    @Test
    void testSanitizeLinksAddBlankTarget() {
        String input = "<a href=\"https://example.com\">Link</a>";
        String result = sanitizer.sanitize(input);
        assertTrue(result.contains("target=\"_blank\""));
        assertTrue(result.contains("rel=\"noopener noreferrer\""));
    }

    @Test
    void testConvertToPlainText() {
        String input = "<p>Line 1</p><p>Line 2</p><ul><li>Item A</li><li>Item B</li></ul>";
        String plain = sanitizer.convertToPlainText(input);
        assertTrue(plain.contains("Line 1"));
        assertTrue(plain.contains("Line 2"));
        assertTrue(plain.contains("Item A"));
        assertTrue(plain.contains("Item B"));
    }

    @org.junit.jupiter.api.Test
    @org.junit.jupiter.api.DisplayName("content pinned to the screen (position fixed / sticky) is unpinned; other styles stay")
    void unpinsFixedAndStickyContent() {
        String out = sanitizer.sanitize("<div style=\"position: fixed !important; top:0; left:0; color:red\">Sign in again</div>"
                + "<p style=\"position:sticky;font-weight:bold\">x</p><span style=\"position:relative\">y</span>");
        org.junit.jupiter.api.Assertions.assertFalse(out.toLowerCase().contains("fixed"), out);
        org.junit.jupiter.api.Assertions.assertFalse(out.toLowerCase().contains("sticky"), out);
        org.junit.jupiter.api.Assertions.assertTrue(out.contains("color:red"), out);
        org.junit.jupiter.api.Assertions.assertTrue(out.contains("position:relative"), out);
    }
}
