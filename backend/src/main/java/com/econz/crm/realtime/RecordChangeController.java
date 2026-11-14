package com.econz.crm.realtime;

import com.econz.crm.common.response.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The live-update feed open pages poll. It only says which records changed (type, id, what kind of change), never
 * their contents: a page that cares re-reads the record through its usual, access-checked endpoint. Any signed-in user
 * may read it.
 */
@RestController
@RequestMapping("/api/v1/changes")
@RequiredArgsConstructor
public class RecordChangeController {

    private final RecordChangeFeed feed;

    @GetMapping
    public ResponseEntity<ApiResponse<RecordChangeFeed.Page>> changes(@RequestParam(required = false) Long after) {
        return ResponseEntity.ok(ApiResponse.of(feed.since(after)));
    }
}
