package com.econz.crm.campaign;

import com.econz.crm.user.User;
import com.econz.crm.user.signature.UserSignature;
import com.econz.crm.user.signature.UserSignatureRepository;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** {{senderSignature}} puts the sending user's default signature into a campaign email. */
class CampaignSignatureTest {

    private final CampaignEmailRenderer.Tracking tracking = new CampaignEmailRenderer.Tracking("https://crm/unsub", null, null);

    private CampaignEmail email(String body) {
        CampaignEmail e = new CampaignEmail();
        e.setSubject("Hello {{firstName}}");
        e.setBodyHtml(body);
        e.setContentType(CampaignEmail.ContentType.RICH_TEXT);
        return e;
    }

    @Test
    void theSendersDefaultSignatureReplacesTheTag() {
        User sender = User.builder().id(UUID.randomUUID()).name("Pardhesh Maddala").email("p@econz.net").build();
        UserSignatureRepository repo = mock(UserSignatureRepository.class);
        when(repo.findByUserIdAndIsDefaultTrue(sender.getId())).thenReturn(Optional.of(
                UserSignature.builder().user(sender).name("Work").htmlContent("<p><b>Pardhesh</b><br>Econz &amp; Co</p>").build()));
        CampaignEmailRenderer renderer = new CampaignEmailRenderer();
        renderer.setSignatures(repo);

        CampaignEmailRenderer.Rendered r = renderer.render(email("<p>Hi {{firstName}}</p>{{senderSignature}}"),
                new CampaignEmailRenderer.Recipient("Asha", "Rao", null), sender, tracking, "Hi {{firstName}}\n{{ senderSignature }}");

        assertThat(r.html()).contains("<p>Hi Asha</p>").contains("class=\"crm-signature\"").contains("<b>Pardhesh</b>")
                .doesNotContain("senderSignature").doesNotContain("&lt;b&gt;");
        assertThat(r.text()).contains("Hi Asha").contains("Pardhesh").doesNotContain("senderSignature");
    }

    @Test
    void noSignatureMeansTheTagDisappears() {
        User sender = User.builder().id(UUID.randomUUID()).name("No Sig").email("n@econz.net").build();
        UserSignatureRepository repo = mock(UserSignatureRepository.class);
        when(repo.findByUserIdAndIsDefaultTrue(sender.getId())).thenReturn(Optional.empty());
        CampaignEmailRenderer renderer = new CampaignEmailRenderer();
        renderer.setSignatures(repo);

        CampaignEmailRenderer.Rendered r = renderer.render(email("<p>Hi</p>{{senderSignature}}"),
                new CampaignEmailRenderer.Recipient("Asha", null, null), sender, tracking, "Hi");

        assertThat(r.html()).startsWith("<p>Hi</p>").doesNotContain("senderSignature").doesNotContain("crm-signature");
    }
}
