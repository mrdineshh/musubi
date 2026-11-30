package com.econz.crm.issues;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.ActivityType;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** The audit log never keeps an email's subject line; titles of notes, calls and tasks stay. */
class EmailSubjectAuditTest {

    private static String kept(ActivityType type, String subject) {
        return (String) ReflectionTestUtils.invokeMethod(ActivityService.class, "auditSubject",
                Activity.builder().activityType(type).subject(subject).build());
    }

    @Test
    void onlyEmailsLoseTheirSubject() {
        assertEquals("", kept(ActivityType.EMAIL, "Salary details"));
        assertEquals("Follow up", kept(ActivityType.TASK, "Follow up"));
        assertEquals("", kept(ActivityType.NOTE, null));
    }
}
