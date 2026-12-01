-- Activating a campaign used to record the owner's sending approval by itself. Those approvals were never given, so
-- they are removed and the owner is asked on the Journey tab. An approval that was really clicked has its audit entry
-- and stays. Running campaigns are left alone so that nothing stops in the middle of sending.
DELETE FROM campaign_sender_approvals a
 WHERE NOT EXISTS (SELECT 1 FROM audit_logs l
                    WHERE l.action = 'CAMPAIGN_SENDING_APPROVED'
                      AND l.record_id = a.campaign_id
                      AND l.actor_user_id = a.user_id)
   AND NOT EXISTS (SELECT 1 FROM campaigns c
                    WHERE c.id = a.campaign_id AND c.status = 'ACTIVE');
