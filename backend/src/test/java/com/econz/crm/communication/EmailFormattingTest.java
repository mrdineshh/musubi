package com.econz.crm.communication;

import com.econz.crm.common.service.HtmlSanitizerService;
import org.junit.jupiter.api.Test;

import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What the CRM's email editor produces must reach Gmail intact: formatting survives the sanitizer, and pasted
 * images (data: URLs, which Gmail does not show) are turned into inline cid: parts.
 */
class EmailFormattingTest {

    private final HtmlSanitizerService sanitizer = new HtmlSanitizerService();

    /** The markup Chrome's editing commands produce for each toolbar button (captured from the editor). */
    private static final String EDITOR_HTML = """
            <div>Plain <b>bold</b> <i>italic</i> <u>underline</u> <strike>struck</strike></div>
            <div><font color="#d93025">red text</font> <span style="background-color: rgb(255, 235, 59);">highlighted</span></div>
            <div style="text-align: center;">centred</div><div style="text-align: right;">right</div>
            <ul><li>bullet</li></ul><ol><li>number</li></ol>
            <blockquote style="margin: 0 0 0 40px; border: none; padding: 0px;"><div>indented</div></blockquote>
            <div><a href="https://econz.net">a link</a> <img src="https://econz.net/logo.png"> 😀</div>
            <div class="crm-signature" style="margin-top:14px;"><div><b>Pardhesh</b></div><div>Econz</div></div>
            """;

    @Test
    void everyToolbarFormatSurvivesTheSanitizer() {
        String out = sanitizer.sanitize(EDITOR_HTML);
        assertThat(out)
                .contains("<b>bold</b>", "<i>italic</i>", "<u>underline</u>", "<strike>struck</strike>")
                .contains("<font color=\"#d93025\">red text</font>")
                .contains("background-color: rgb(255, 235, 59)")
                .contains("text-align: center", "text-align: right")
                .contains("<ul>", "<ol>", "<li>bullet</li>")
                .contains("margin: 0 0 0 40px")
                .contains("href=\"https://econz.net\"", "src=\"https://econz.net/logo.png\"", "😀")
                .contains("class=\"crm-signature\"", "<b>Pardhesh</b>");
        // links open in a new tab in the recipient's client
        assertThat(out).contains("target=\"_blank\"");
    }

    @Test
    void pastedImagesBecomeInlineParts() {
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 1, 2, 3};
        String b64 = Base64.getEncoder().encodeToString(png);
        String html = "<p>see <img src=\"data:image/png;base64," + b64 + "\"> and <img src='data:image/jpeg;base64," + b64 + "'></p>"
                + "<img src=\"https://econz.net/logo.png\">";

        InlineImages result = InlineImages.extract(html);

        assertThat(result.images()).hasSize(2);
        assertThat(result.images().get(0).contentType()).isEqualTo("image/png");
        assertThat(result.images().get(0).bytes()).isEqualTo(png);
        assertThat(result.images().get(1).fileName()).isEqualTo("image2.jpg");
        assertThat(result.html()).doesNotContain("data:image")
                .contains("src=\"cid:" + result.images().get(0).cid() + "\"")
                .contains("src='cid:" + result.images().get(1).cid() + "'")
                .contains("src=\"https://econz.net/logo.png\"");
    }

    @Test
    void htmlWithoutPastedImagesIsLeftAlone() {
        String html = "<p>hello <img src=\"https://x.y/z.png\"></p>";
        InlineImages result = InlineImages.extract(html);
        assertThat(result.images()).isEmpty();
        assertThat(result.html()).isEqualTo(html);
    }
}
