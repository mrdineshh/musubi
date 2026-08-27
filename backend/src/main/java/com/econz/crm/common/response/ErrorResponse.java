package com.econz.crm.common.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class ErrorResponse {

    private ErrorBody error;

    public static ErrorResponse of(String code, String message, List<FieldError> details) {
        return new ErrorResponse(new ErrorBody(code, message, details));
    }

    public static ErrorResponse of(String code, String message) {
        return of(code, message, List.of());
    }

    @Data
    @AllArgsConstructor
    @NoArgsConstructor
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public static class ErrorBody {
        private String code;
        private String message;
        private List<FieldError> details;
    }

    @Data
    @AllArgsConstructor
    public static class FieldError {
        private String field;
        private String message;
    }
}
