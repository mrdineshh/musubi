package com.econz.crm.assistant.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

/**
 * The structured, non-text parts of an assistant reply. Stored as jsonb on the message and returned
 * to the frontend, which renders each list with a dedicated component.
 */
@Data
@NoArgsConstructor
@JsonInclude(JsonInclude.Include.NON_EMPTY)
@JsonIgnoreProperties(ignoreUnknown = true)
public class AssistantBlocks {

    private List<Card> cards = new ArrayList<>();
    private List<Metric> metrics = new ArrayList<>();
    private List<Chart> charts = new ArrayList<>();
    private List<Action> actions = new ArrayList<>();
    private List<Source> sources = new ArrayList<>();

    @com.fasterxml.jackson.annotation.JsonIgnore
    public boolean isEmpty() {
        return cards.isEmpty() && metrics.isEmpty() && charts.isEmpty() && actions.isEmpty() && sources.isEmpty();
    }

    /** Same shape as the frontend AiRecordCard. */
    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Card {
        private String type;       // DEAL | COMPANY | CONTACT | CAMPAIGN
        private String id;
        private String title;
        private String subtitle;
        private String badge;
        private String badgeTheme; // green | amber | blue | rose | gray
        private List<String> route;
    }

    /** Same shape as the frontend AiMetric. */
    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Metric {
        private String label;
        private String value;
        private String sub;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Chart {
        private String type;   // bar | line | pie | doughnut
        private String title;
        private List<String> labels;
        private List<Dataset> datasets;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Dataset {
        private String label;
        private List<Double> data;
    }

    /** A button the user can press, e.g. "Open Deals". */
    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Action {
        private String type;   // NAVIGATE
        private String label;
        private String route;  // in-app URL, e.g. /deals/123
    }

    /** What data backed the answer, so the user can verify it. */
    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Source {
        private String kind;   // REPORT | QUERY | DASHBOARD | GUIDE
        private String label;
    }
}
