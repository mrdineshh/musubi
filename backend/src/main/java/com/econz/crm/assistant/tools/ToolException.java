package com.econz.crm.assistant.tools;

/** A tool call the model can recover from; the message is sent back to the model verbatim. */
public class ToolException extends RuntimeException {

    public ToolException(String message) {
        super(message);
    }
}
