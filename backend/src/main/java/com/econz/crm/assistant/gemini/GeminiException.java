package com.econz.crm.assistant.gemini;

/** The model call failed (network, auth, quota, safety block). The message is safe to show to users. */
public class GeminiException extends RuntimeException {

    public GeminiException(String message) {
        super(message);
    }

    public GeminiException(String message, Throwable cause) {
        super(message, cause);
    }
}
