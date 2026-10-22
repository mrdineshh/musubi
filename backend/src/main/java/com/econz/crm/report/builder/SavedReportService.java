package com.econz.crm.report.builder;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Saved report CRUD.
 *
 * <ul>
 *   <li>Anyone with report.view can save private reports for themselves.</li>
 *   <li>Sharing with everyone needs report.create.</li>
 *   <li>Only the owner, or a user with report.manage / report.edit / report.delete, can change or delete.</li>
 * </ul>
 * A saved report never carries data or grants access: it is re-run against the viewer's own visibility.
 */
@Service
@RequiredArgsConstructor
public class SavedReportService {

    public record SavedReportRequest(String name, String description, String sharing, ReportDefinition definition) {}

    public record SavedReportView(
            UUID id,
            String name,
            String description,
            String objectType,
            String sharing,
            UUID ownerId,
            String ownerName,
            boolean mine,
            boolean canEdit,
            LocalDateTime updatedAt,
            ReportDefinition definition) {}

    private final SavedReportRepository repository;
    private final ReportBuilderEngine engine;
    private final RbacService rbacService;

    @Transactional(readOnly = true)
    public List<SavedReportView> list(User user) {
        return repository.findVisibleTo(user.getId()).stream().map(r -> toView(r, user)).toList();
    }

    @Transactional(readOnly = true)
    public SavedReportView get(UUID id, User user) {
        SavedReport r = find(id);
        requireVisible(r, user);
        return toView(r, user);
    }

    @Transactional
    public SavedReportView create(SavedReportRequest req, User user) {
        SavedReport r = new SavedReport();
        r.setOwner(user);
        apply(r, req, user);
        return toView(repository.save(r), user);
    }

    @Transactional
    public SavedReportView update(UUID id, SavedReportRequest req, User user) {
        SavedReport r = find(id);
        requireCanModify(r, user, "report.edit");
        apply(r, req, user);
        return toView(repository.save(r), user);
    }

    @Transactional
    public void delete(UUID id, User user) {
        SavedReport r = find(id);
        requireCanModify(r, user, "report.delete");
        repository.delete(r);
    }

    // ─── Internals ─────────────────────────────────────────────────────────────

    private void apply(SavedReport r, SavedReportRequest req, User user) {
        if (req == null || req.name() == null || req.name().isBlank()) {
            throw new IllegalArgumentException("Report name is required.");
        }
        if (req.name().trim().length() > 200) {
            throw new IllegalArgumentException("Report name must be 200 characters or fewer.");
        }
        if (req.definition() == null) {
            throw new IllegalArgumentException("Report definition is required.");
        }
        engine.validate(req.definition());

        String sharing = req.sharing() == null ? "PRIVATE" : req.sharing().trim().toUpperCase();
        if (!sharing.equals("PRIVATE") && !sharing.equals("EVERYONE")) {
            throw new IllegalArgumentException("Sharing must be PRIVATE or EVERYONE.");
        }
        if (sharing.equals("EVERYONE") && !rbacService.hasPermission(user, "report.create")) {
            throw new ForbiddenException("You do not have permission to share reports with everyone.");
        }

        ReportDefinition def = req.definition();
        def.setPage(0);
        r.setName(req.name().trim());
        r.setDescription(req.description() == null || req.description().isBlank() ? null : req.description().trim());
        r.setObjectType(ReportObject.parse(def.getObject()).name());
        r.setDefinition(def);
        r.setSharing(sharing);
    }

    private SavedReport find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Saved report", "id", id));
    }

    private void requireVisible(SavedReport r, User user) {
        boolean mine = r.getOwner().getId().equals(user.getId());
        if (!mine && !"EVERYONE".equals(r.getSharing())) {
            // Same response as a missing report so private report ids are not discoverable.
            throw ResourceNotFoundException.of("Saved report", "id", r.getId());
        }
    }

    private boolean canModify(SavedReport r, User user, String permission) {
        return r.getOwner().getId().equals(user.getId())
                || rbacService.hasPermission(user, "report.manage")
                || (r.getSharing().equals("EVERYONE") && rbacService.hasPermission(user, permission));
    }

    private void requireCanModify(SavedReport r, User user, String permission) {
        requireVisible(r, user);
        if (!canModify(r, user, permission)) {
            throw new ForbiddenException("Only the report owner can change this report.");
        }
    }

    private SavedReportView toView(SavedReport r, User user) {
        boolean mine = r.getOwner().getId().equals(user.getId());
        return new SavedReportView(
                r.getId(), r.getName(), r.getDescription(), r.getObjectType(), r.getSharing(),
                r.getOwner().getId(), r.getOwner().getDisplayName(), mine,
                canModify(r, user, "report.edit"), r.getUpdatedAt(), r.getDefinition());
    }
}
