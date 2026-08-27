package com.econz.crm.common.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Data;
import org.springframework.data.domain.Page;

import java.util.List;

@Data
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class PagedApiResponse<T> {
    private PagedData<T> data;

    @Data
    @AllArgsConstructor
    public static class PagedData<T> {
        private List<T> content;
        private long totalElements;
        private int totalPages;
        private int size;
        private int number;
    }

    public static <T> PagedApiResponse<T> of(Page<T> page) {
        return new PagedApiResponse<>(
            new PagedData<>(
                page.getContent(),
                page.getTotalElements(),
                page.getTotalPages(),
                page.getSize(),
                page.getNumber()
            )
        );
    }
}
