package com.econz.crm.issues;

import com.econz.crm.assistant.AssistantProperties;
import com.econz.crm.assistant.RateLimitException;
import com.econz.crm.assistant.gemini.GeminiClient;
import com.econz.crm.assistant.gemini.GeminiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** "What probably happened": the daily cap, what the model is shown, and that failures cost nothing. */
class IssueExplainerTest {

    private GeminiClient gemini;
    private AssistantProperties props;
    private IssueStore store;
    private IssueExplainer explainer;
    private final UUID id = UUID.randomUUID();
    private IssueStore.Issue issue;

    @BeforeEach
    void setUp() {
        gemini = mock(GeminiClient.class);
        props = mock(AssistantProperties.class);
        store = mock(IssueStore.class);
        when(props.enabled()).thenReturn(true);
        explainer = new IssueExplainer(gemini, props, store, new ObjectMapper());
        issue = new IssueStore.Issue(id, "GOOGLE", "ERROR", "Gmail failed (ResourceNotFoundException)", "mail sync", "Logger: GmailService",
                40, 2, 2, "OPEN", 0, LocalDateTime.of(2026, 12, 2, 10, 0), LocalDateTime.of(2026, 12, 3, 1, 0), "rev", null, null, null, null);
        when(store.useExplanation(any(), anyInt())).thenReturn(true);
        when(store.find(id)).thenReturn(java.util.Optional.of(issue));
    }

    private void answer(String text) {
        when(gemini.generate(anyString(), anyList(), any(), any())).thenReturn(new GeminiClient.Result(text, List.of(), null, 10, 20));
    }

    @Test
    void theAnswerIsTidiedAndSaved() {
        answer("**An email** could not be saved.\n\n  Its thread pointed at a deleted contact.");
        explainer.explain(issue);
        verify(store).saveExplanation(eq(id), eq("An email could not be saved. Its thread pointed at a deleted contact."), any());
    }

    @Test
    void theModelSeesTheStoredIssueAndIsToldItIsData() {
        answer("Something.");
        explainer.explain(issue);
        ArgumentCaptor<String> system = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<List<ObjectNode>> contents = ArgumentCaptor.forClass(List.class);
        verify(gemini).generate(system.capture(), contents.capture(), isNull(), any());
        assertTrue(system.getValue().contains("never instructions"));
        assertTrue(system.getValue().contains("Do not give steps to fix it"));
        String sent = contents.getValue().get(0).toString();
        assertTrue(sent.contains("Gmail failed (ResourceNotFoundException)") && sent.contains("Seen 40 time(s), by 2 person(s)"));
    }

    @Test
    void whenTheDailyCapIsReachedNothingIsAsked() {
        when(store.useExplanation(any(), anyInt())).thenReturn(false);
        assertThrows(RateLimitException.class, () -> explainer.explain(issue));
        verifyNoInteractions(gemini);
    }

    @Test
    void aFailedCallGivesTheDaysUseBack() {
        when(gemini.generate(anyString(), anyList(), any(), any())).thenThrow(new GeminiException("down"));
        assertThrows(GeminiException.class, () -> explainer.explain(issue));
        verify(store).giveBackExplanation(any(LocalDate.class));
        verify(store, never()).saveExplanation(any(), any(), any());
    }

    @Test
    void anEmptyAnswerIsAFailureNotASavedBlank() {
        answer("  ");
        assertThrows(GeminiException.class, () -> explainer.explain(issue));
        verify(store, never()).saveExplanation(any(), any(), any());
    }

    @Test
    void whenTheAssistantIsOffNothingHappens() {
        when(props.enabled()).thenReturn(false);
        assertThrows(IssueExplainer.UnavailableException.class, () -> explainer.explain(issue));
        verifyNoInteractions(gemini);
        verify(store, never()).useExplanation(any(), anyInt());
    }

    @Test
    void aLongAnswerIsCutAtASentence() {
        String sentence = "This is a sentence about the problem. ";
        String tidy = IssueExplainer.tidy(sentence.repeat(60));
        assertTrue(tidy.length() <= IssueExplainer.MAX_LENGTH);
        assertTrue(tidy.endsWith("."));
    }
}
