package com.econz.crm.common.pagination;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import java.util.Set;

public final class PageableUtils {

    private static final Set<String> ALLOWED_SORT_FIELDS = Set.of("createdAt", "updatedAt");
    private static final int MAX_PAGE_SIZE = 100;

    private PageableUtils() {}

    /**
     * Builds a validated Pageable from API query parameters.
     * Enforces: max page size, allowed sort fields, and default sort direction.
     */
    public static Pageable build(int page, int size, String sort, String direction) {
        if (size > MAX_PAGE_SIZE) {
            size = MAX_PAGE_SIZE;
        }
        if (page < 0) {
            page = 0;
        }

        if (sort != null && !sort.isBlank()) {
            String[] parts = sort.split(",");
            String sortField = parts[0].trim();
            String sortDirection = parts.length > 1 ? parts[1].trim() : direction;

            if (!ALLOWED_SORT_FIELDS.contains(sortField)) {
                throw new IllegalArgumentException(
                    "Invalid sort field '" + sortField + "'. Allowed fields: createdAt, updatedAt.");
            }
            Sort.Direction dir = "desc".equalsIgnoreCase(sortDirection)
                    ? Sort.Direction.DESC : Sort.Direction.ASC;
            return PageRequest.of(page, size, Sort.by(dir, sortField));
        }

        // Default: sort by createdAt DESC
        return PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
    }
}
