-- Ground rule: an internal Econz address (name@econz.net, or any sub-domain such as name@demo.econz.net) can never become a CRM
-- contact. The application checks first (InternalContactPolicy) and answers with a clear message; this trigger is the safety
-- net underneath, so no code path, script or manual edit can add one.
--
-- An UPDATE that leaves the email as it is passes, so contacts created before this rule can still be edited (reassigned,
-- renamed and so on). Keep this pattern in step with app.contacts.blocked-domains.

CREATE OR REPLACE FUNCTION block_internal_contact_email() RETURNS trigger AS $$
BEGIN
    IF NEW.email IS NOT NULL
       AND lower(trim(NEW.email)) ~ '@([a-z0-9-]+\.)*econz\.net$'
       AND (TG_OP = 'INSERT' OR NEW.email IS DISTINCT FROM OLD.email) THEN
        RAISE EXCEPTION 'Econz team members cannot be added as contacts (%).', NEW.email
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_contacts_block_internal_email ON contacts;
CREATE TRIGGER trg_contacts_block_internal_email
    BEFORE INSERT OR UPDATE OF email ON contacts
    FOR EACH ROW EXECUTE FUNCTION block_internal_contact_email();
