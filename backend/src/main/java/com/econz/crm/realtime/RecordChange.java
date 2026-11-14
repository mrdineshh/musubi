package com.econz.crm.realtime;

import java.util.UUID;

/**
 * One "this record changed" note.
 *
 * @param objectType COMPANY, CONTACT, DEAL, CONTRACT or CAMPAIGN
 * @param recordId   the record
 * @param kind       what changed about it: RECORD (its own fields, owner, sharing, account details), ACTIVITY (its
 *                   timeline: a note, call, task, meeting or email linked to it) or RELATED (a record linked to it,
 *                   such as a deal, contact or contract)
 */
public record RecordChange(String objectType, UUID recordId, String kind) {

    public static final String RECORD = "RECORD";
    public static final String ACTIVITY = "ACTIVITY";
    public static final String RELATED = "RELATED";
}
