package com.econz.crm.contract.agreement;

import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractKind;
import com.econz.crm.contract.ContractLineItem;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * What a document is drawn from: the template text, the product annexures by product category (Google Workspace,
 * Microsoft...), the customer's country (for a customer outside India) and who signs for Econz until someone has.
 */
public record AgreementSource(String body, Map<String, String> annexures, String country, String econzSigner, String econzSignerTitle) {

    /** The annexure texts for the product categories on the contract, in the order the products appear. */
    public List<String> annexuresFor(Contract c) {
        List<String> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ContractLineItem l : c.getLineItems()) {
            String category = l.getCategoryName();
            if (category == null || !seen.add(category)) continue;
            String text = annexures == null ? null : annexures.get(category);
            if (text != null && !text.isBlank()) out.add(text);
        }
        return out;
    }

    /** The built-in templates, as first written from Econz's Orbit agreements. */
    public static AgreementSource defaults(ContractKind kind) {
        return new AgreementSource(defaultBody(kind), Map.of("Google Workspace", resource("annexures-google-workspace.txt")), null, null, null);
    }

    public static String defaultBody(ContractKind kind) {
        return resource(kind == ContractKind.NDA ? "nda.txt" : "order.txt");
    }

    public static String defaultAnnexures(String category) {
        return "Google Workspace".equalsIgnoreCase(category) ? resource("annexures-google-workspace.txt") : "";
    }

    static String resource(String name) {
        try (InputStream in = AgreementSource.class.getResourceAsStream("/contract-templates/" + name)) {
            // a checkout on Windows gives these files CRLF; the template language and its upgrades expect LF
            return in == null ? "" : new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n");
        } catch (Exception e) {
            return "";
        }
    }
}
