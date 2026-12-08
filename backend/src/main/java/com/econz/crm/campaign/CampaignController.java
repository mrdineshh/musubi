package com.econz.crm.campaign;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.campaign.CampaignDtos.*;
import com.econz.crm.common.pagination.PageableUtils;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Campaigns API (phase 1: campaigns, audience, email assets).
 *
 * <ul>
 *   <li>GET|PUT /{id}/journey, POST /{id}/journey/approve, GET /{id}/journey/steps/{step}/people</li>
 *   <li>GET /{id}/analytics, GET /sending-status, POST /{id}/emails/{emailId}/send</li>
 *   <li>GET /summary, GET /by-contact/{contactId}, GET / (list), GET /{id}, POST /, PUT /{id}, DELETE /{id}, PUT /{id}/status</li>
 *   <li>GET|POST /{id}/contacts, DELETE /{id}/contacts/{contactId}</li>
 *   <li>GET|POST /{id}/emails, GET|PUT|DELETE /{id}/emails/{emailId}</li>
 * </ul>
 * Reading needs campaign.view; writes need campaign.create / campaign.edit / campaign.delete, and the service then
 * checks that the user owns the campaign (only the owner changes it).
 */
@RestController
@RequestMapping("/api/v1/campaigns")
@RequiredArgsConstructor
public class CampaignController {

    private final CampaignService campaignService;
    private final CampaignSendService sendService;
    private final CampaignJourneyService journeyService;
    private final CampaignEmailTestService testService;
    private final RbacService rbacService;
    private final CampaignAccessGuard guard;
    private final com.econz.crm.audit.AuditLogService auditLog;

    @GetMapping("/summary")
    public ResponseEntity<ApiResponse<SummaryView>> summary(@CurrentUser User user) {
        rbacService.requirePermission(user, "campaign.view");
        return ResponseEntity.ok(ApiResponse.of(campaignService.summary(user)));
    }

    @GetMapping
    public ResponseEntity<PagedApiResponse<CampaignView>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) CampaignStatus status,
            @RequestParam(required = false) UUID ownerId,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction) {
        rbacService.requirePermission(user, "campaign.view");
        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        return ResponseEntity.ok(PagedApiResponse.of(campaignService.list(search, status, ownerId, pageable, user)));
    }

    @GetMapping("/sending-status")
    public ResponseEntity<ApiResponse<CampaignSendService.SendingStatus>> sendingStatus(@CurrentUser User user) {
        rbacService.requirePermission(user, "campaign.view");
        return ResponseEntity.ok(ApiResponse.of(sendService.status(user)));
    }

    @GetMapping("/by-contact/{contactId}")
    public ResponseEntity<ApiResponse<List<ContactCampaign>>> byContact(
            @CurrentUser User user, @PathVariable UUID contactId) {
        rbacService.requirePermission(user, "campaign.view");
        return ResponseEntity.ok(ApiResponse.of(campaignService.campaignsOfContact(contactId, user)));
    }

    @GetMapping("/{id}/journey")
    public ResponseEntity<ApiResponse<CampaignJourneyService.JourneyView>> journey(@CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(journeyService.get(id, user)));
    }

    @PutMapping("/{id}/journey")
    public ResponseEntity<ApiResponse<CampaignJourneyService.JourneyView>> saveJourney(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody JourneyDefinition journey) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        CampaignJourneyService.JourneyView saved = journeyService.save(id, journey, user);
        audit(user, "CAMPAIGN_JOURNEY_SAVED", id, "Saved the journey (" + (journey.getSteps() == null ? 0 : journey.getSteps().size()) + " steps)");
        return ResponseEntity.ok(ApiResponse.of(saved));
    }

    /** A sender confirms the journey may send from their Gmail. */
    @PostMapping("/{id}/journey/approve")
    public ResponseEntity<ApiResponse<CampaignJourneyService.JourneyView>> approveJourney(
            @CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        CampaignJourneyService.JourneyView approved = journeyService.approve(id, user);
        audit(user, "CAMPAIGN_SENDING_APPROVED", id, "Approved sending the journey from their own Gmail");
        return ResponseEntity.ok(ApiResponse.of(approved));
    }

    /** Who is standing on one step of the journey right now. */
    @GetMapping("/{id}/journey/steps/{step}/people")
    public ResponseEntity<PagedApiResponse<CampaignDtos.JourneyPerson>> journeyPeople(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable int step,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "25") int size) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100));
        return ResponseEntity.ok(PagedApiResponse.of(campaignService.journeyPeople(id, step, pageable, user)));
    }

    @GetMapping("/{id}/analytics")
    public ResponseEntity<ApiResponse<CampaignAnalytics>> analytics(@CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(campaignService.analytics(id)));
    }

    /** One email in depth: figures, links, and what each recipient did with it. */
    @GetMapping("/{id}/emails/{emailId}/analysis")
    public ResponseEntity<ApiResponse<CampaignDtos.EmailAnalysis>> emailAnalysis(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID emailId) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(campaignService.emailAnalysis(id, emailId, user)));
    }

    /** Who opened, clicked, replied or unsubscribed: the people to follow up with. */
    @GetMapping("/{id}/people")
    public ResponseEntity<ApiResponse<java.util.List<CampaignDtos.RecipientEngagement>>> people(
            @CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(campaignService.people(id, user)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<CampaignView>> get(@CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(campaignService.get(id, user)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<CampaignView>> create(@CurrentUser User user, @RequestBody CampaignRequest req) {
        rbacService.requirePermission(user, "campaign.create");
        CampaignView created = campaignService.create(req, user);
        audit(user, "CAMPAIGN_CREATED", created.id(), "Created campaign \"" + created.name() + "\"");
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(created));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<CampaignView>> update(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody CampaignRequest req) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        CampaignView updated = campaignService.update(id, req, user);
        audit(user, "CAMPAIGN_UPDATED", id, "Updated campaign \"" + updated.name() + "\"");
        return ResponseEntity.ok(ApiResponse.of(updated));
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<ApiResponse<CampaignView>> changeStatus(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody StatusRequest req) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        CampaignView changed = campaignService.changeStatus(id, req.status(), user);
        audit(user, "CAMPAIGN_STATUS_CHANGED", id, "Campaign \"" + changed.name() + "\" is now " + changed.status());
        return ResponseEntity.ok(ApiResponse.of(changed));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "campaign.delete");
        String name = guard.requireView(user, id).getName();
        campaignService.delete(id, user);
        audit(user, "CAMPAIGN_DELETED", id, "Deleted campaign \"" + name + "\"");
        return ResponseEntity.noContent().build();
    }

    // ─── Audience ──────────────────────────────────────────────────────────────

    @GetMapping("/{id}/contacts")
    public ResponseEntity<PagedApiResponse<AudienceMember>> audience(
            @CurrentUser User user,
            @PathVariable UUID id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        // Audience rows have their own timestamp (addedAt); the shared PageableUtils only knows createdAt/updatedAt.
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                Sort.by(Sort.Direction.DESC, "addedAt"));
        return ResponseEntity.ok(PagedApiResponse.of(campaignService.audience(id, pageable, user)));
    }

    @PostMapping("/{id}/contacts")
    public ResponseEntity<ApiResponse<AddContactsResult>> addContacts(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody AddContactsRequest req) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        AddContactsResult added = campaignService.addContacts(id, req == null ? null : req.contactIds(), user);
        audit(user, "CAMPAIGN_AUDIENCE_ADDED", id, "Added " + added.added() + " contact(s) to the audience");
        return ResponseEntity.ok(ApiResponse.of(added));
    }

    @DeleteMapping("/{id}/contacts/{contactId}")
    public ResponseEntity<Void> removeContact(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID contactId) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        campaignService.removeContact(id, contactId, user);
        audit(user, "CAMPAIGN_AUDIENCE_REMOVED", id, "Removed a contact from the audience");
        return ResponseEntity.noContent().build();
    }

    // ─── Emails ────────────────────────────────────────────────────────────────

    @GetMapping("/{id}/emails")
    public ResponseEntity<ApiResponse<List<EmailView>>> emails(@CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(campaignService.emails(id)));
    }

    @GetMapping("/{id}/emails/{emailId}")
    public ResponseEntity<ApiResponse<EmailView>> email(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID emailId) {
        rbacService.requirePermission(user, "campaign.view");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(campaignService.email(id, emailId)));
    }

    @PostMapping("/{id}/emails")
    public ResponseEntity<ApiResponse<EmailView>> createEmail(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody EmailRequest req) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        EmailView created = campaignService.createEmail(id, req, user);
        audit(user, "CAMPAIGN_EMAIL_CREATED", id, "Added the email \"" + created.name() + "\"");
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(created));
    }

    @PutMapping("/{id}/emails/{emailId}")
    public ResponseEntity<ApiResponse<EmailView>> updateEmail(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID emailId, @RequestBody EmailRequest req) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        EmailView updated = campaignService.updateEmail(id, emailId, req, user);
        audit(user, "CAMPAIGN_EMAIL_UPDATED", id, "Changed the email \"" + updated.name() + "\"");
        return ResponseEntity.ok(ApiResponse.of(updated));
    }

    /** Sends the email being designed to the user's own address (nothing has to be saved first). */
    @PostMapping("/{id}/emails/test")
    public ResponseEntity<ApiResponse<TestSendResult>> testEmail(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody EmailRequest req,
            @RequestParam(required = false) UUID emailId) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(testService.sendTest(id, req, user, emailId)));
    }

    /** Queues the email for the whole audience; the send job delivers it from the sender's Gmail. */
    @PostMapping("/{id}/emails/{emailId}/send")
    public ResponseEntity<ApiResponse<CampaignSendService.QueueResult>> sendEmail(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID emailId) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        CampaignSendService.QueueResult queued = sendService.queue(id, emailId, user);
        audit(user, "CAMPAIGN_EMAIL_SENT", id, "Queued an email to " + queued.queued() + " recipient(s)");
        return ResponseEntity.ok(ApiResponse.of(queued));
    }

    @DeleteMapping("/{id}/emails/{emailId}")
    public ResponseEntity<Void> deleteEmail(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID emailId) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        campaignService.deleteEmail(id, emailId, user);
        audit(user, "CAMPAIGN_EMAIL_DELETED", id, "Deleted an email");
        return ResponseEntity.noContent().build();
    }

    private void audit(User actor, String action, UUID campaignId, String description) {
        auditLog.log(actor, action, "CAMPAIGN", campaignId, description, null, null, null);
    }
}
