package com.econz.crm.assistant;

import com.econz.crm.assistant.dto.AssistantDtos.ChatRequest;
import com.econz.crm.assistant.dto.AssistantDtos.ChatResponse;
import com.econz.crm.auth.CurrentUserArgumentResolver;
import com.econz.crm.user.User;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Regression test: POST /api/v1/assistant/chat/stream must actually stream Server-Sent Events.
 * It used to be declared ResponseEntity&lt;?&gt;, which hides the SseEmitter type from Spring MVC, so every call failed with
 * "No converter for SseEmitter with preset Content-Type 'text/event-stream'" and the UI showed a generic error.
 */
class AssistantControllerStreamTest {

    private final AssistantService service = mock(AssistantService.class);
    private final AssistantProperties props = mock(AssistantProperties.class);
    private final AssistantRateLimiter limiter = mock(AssistantRateLimiter.class);
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private MockMvc mvc;
    private final User user = mock(User.class);

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders
                .standaloneSetup(new AssistantController(service, props, limiter, executor))
                .setCustomArgumentResolvers(new CurrentUserArgumentResolver())
                .build();
    }

    @AfterEach
    void tearDown() {
        executor.shutdownNow();
    }

    @Test
    @SuppressWarnings("unchecked")
    void streamsStatusThenResultAsServerSentEvents() throws Exception {
        when(props.enabled()).thenReturn(true);
        when(service.chatUnthrottled(any(), any(ChatRequest.class), any())).thenAnswer(inv -> {
            ((Consumer<String>) inv.getArgument(2)).accept("Querying deals…");
            return new ChatResponse(UUID.randomUUID(), "A title", null);
        });

        MvcResult started = mvc.perform(post("/api/v1/assistant/chat/stream")
                        .requestAttr("authenticatedUser", user)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"hi\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();

        String body = awaitBody(started, "event:result");
        assertTrue(started.getResponse().getContentType().startsWith("text/event-stream"),
                "content type was " + started.getResponse().getContentType());
        assertTrue(body.contains("event:status"), body);
        assertTrue(body.contains("Querying deals"), body);
        assertTrue(body.contains("event:result"), body);
        verify(limiter).acquire(user);
        verify(limiter, timeout(2000)).release(user);
    }

    @Test
    void disabledAssistantAnswersWithAJson503EvenOnTheStreamEndpoint() throws Exception {
        when(props.enabled()).thenReturn(false);

        mvc.perform(post("/api/v1/assistant/chat/stream")
                        .requestAttr("authenticatedUser", user)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"hi\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(result -> assertTrue(
                        result.getResponse().getContentAsString().contains("ASSISTANT_DISABLED")));
        verifyNoInteractions(limiter);
    }

    private static String awaitBody(MvcResult result, String marker) throws Exception {
        long end = System.currentTimeMillis() + 5000;
        String body = "";
        while (System.currentTimeMillis() < end) {
            body = result.getResponse().getContentAsString();
            if (body.contains(marker)) return body;
            Thread.sleep(25);
        }
        return body;
    }
}
