package com.econz.crm.common.export;

import org.springframework.http.HttpStatus;

/**
 * A Google Sheets export failed. Carries the HTTP status the API should answer with and a message that is safe to
 * show the user. Never maps to 401: the web app treats a 401 as a CRM sign-out.
 */
public class SheetsExportException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public SheetsExportException(HttpStatus status, String code, String message, Throwable cause) {
        super(message, cause);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
