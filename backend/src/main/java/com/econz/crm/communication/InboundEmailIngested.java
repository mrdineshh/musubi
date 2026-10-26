package com.econz.crm.communication;

/**
 * Published after a received email has been stored in the CRM. Other modules (e.g. campaigns, to attribute a reply)
 * listen for it after the ingestion transaction commits, so they can never make the ingestion fail.
 *
 * @param gmailThreadId the CRM conversation (canonical Gmail thread id)
 * @param fromAddress   the sender's address as it appeared in the header
 */
public record InboundEmailIngested(String gmailThreadId, String fromAddress) {}
