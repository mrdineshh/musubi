package com.econz.crm.contract;

import java.util.regex.Pattern;

/**
 * Checks for the Indian tax numbers kept on a company: the PAN (10 characters) and the GSTIN (15 characters). A GSTIN is a
 * state code, then the holder's PAN, then an entity number, the letter Z and a check character, so the three things can be
 * checked against each other. These catch typing mistakes and numbers that cannot exist; they do not ask the tax portal.
 */
public final class TaxIds {

    private static final Pattern PAN = Pattern.compile("^[A-Z]{5}\\d{4}[A-Z]$");
    private static final Pattern GST = Pattern.compile("^\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$");
    private static final String CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    private TaxIds() {}

    /** Upper case with no spaces or dashes; null when empty. */
    public static String normalize(String raw) {
        if (raw == null) return null;
        String v = raw.replaceAll("[\\s-]", "").toUpperCase();
        return v.isEmpty() ? null : v;
    }

    /** What is wrong with this PAN, or null when it is fine (or empty). */
    public static String panProblem(String pan) {
        if (pan == null) return null;
        return PAN.matcher(pan).matches() ? null : "A PAN has 10 characters, five letters, four digits and a letter, for example ABCDE1234F.";
    }

    /** What is wrong with this GST number, or null when it is fine (or empty). */
    public static String gstProblem(String gst) {
        if (gst == null) return null;
        if (!GST.matcher(gst).matches()) return "A GST number has 15 characters, for example 27AAPFU0939F1ZV.";
        int state = Integer.parseInt(gst.substring(0, 2));
        if (!((state >= 1 && state <= 38) || state == 97 || state == 99)) return "The first two digits of the GST number are not a state code.";
        if (CHARS.charAt(checkDigit(gst)) != gst.charAt(14)) return "The last character of this GST number does not match the rest of it, so it is probably mistyped.";
        return null;
    }

    /** The PAN inside a GST number must be the PAN of the same company. */
    public static String mismatch(String gst, String pan) {
        if (gst == null || pan == null || gst.length() != 15) return null;
        return gst.substring(2, 12).equals(pan) ? null : "The PAN inside the GST number (" + gst.substring(2, 12) + ") is not the PAN entered (" + pan + ").";
    }

    private static int checkDigit(String gst) {
        int sum = 0;
        for (int i = 0; i < 14; i++) {
            int v = CHARS.indexOf(gst.charAt(i)) * (i % 2 == 0 ? 1 : 2);
            sum += v / 36 + v % 36;
        }
        return (36 - sum % 36) % 36;
    }
}
