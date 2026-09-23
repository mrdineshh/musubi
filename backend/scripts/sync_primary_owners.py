#!/usr/bin/env python3
"""
Sync Primary Owners with Created By for existing records in Econz CRM (Cloud SQL).

Ensures:
1. All companies have owner_id set to their created_by (or fallback active user if created_by is null).
2. All contacts have owner_id set to their created_by (or fallback active user if created_by is null).
3. All deals have deal_owner_id set to their created_by (or fallback active user if created_by is null).
4. No record remains unassigned (0 NULL owners).
5. Initial record_owner_history records exist for all records.
"""

import os
import sys
import subprocess
from google.cloud.sql.connector import Connector, IPTypes
import pg8000.dbapi

PROJECT_ID = "testing-pardhesh"
REGION = "asia-south1"
INSTANCE_NAME = "econz-crm"
DB_NAME = "econz_crm"
DB_USER = "postgres"

def get_db_password():
    pwd = os.environ.get("DB_PASSWORD")
    if pwd and pwd.strip():
        return pwd.strip()
    
    print("Fetching DB_PASSWORD from Google Secret Manager...", flush=True)
    cmd = ["gcloud", "secrets", "versions", "access", "latest",
           "--secret=ECONZ_DB_PASSWORD", f"--project={PROJECT_ID}"]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True, shell=True)
    return res.stdout.strip()

def run_sync():
    print(f"Connecting to Cloud SQL instance {PROJECT_ID}:{REGION}:{INSTANCE_NAME}/{DB_NAME}...", flush=True)
    db_password = get_db_password()
    connector = Connector()
    conn = connector.connect(
        f"{PROJECT_ID}:{REGION}:{INSTANCE_NAME}",
        "pg8000",
        user=DB_USER,
        password=db_password,
        db=DB_NAME,
        ip_type=IPTypes.PUBLIC
    )
    
    try:
        cursor = conn.cursor()
        
        # 1. Get fallback active user
        cursor.execute("SELECT id, name, email FROM users WHERE is_active = TRUE ORDER BY created_at ASC LIMIT 1")
        fallback_user = cursor.fetchone()
        if not fallback_user:
            raise RuntimeError("No active user found in users table to use as fallback owner!")
        
        fallback_id, fallback_name, fallback_email = fallback_user
        print(f"Fallback active owner: {fallback_name} ({fallback_email}, ID: {fallback_id})", flush=True)
        
        # 2. Sync Companies (owner_id = created_by or fallback)
        print("\n=== 1. SYNCING COMPANIES ===", flush=True)
        cursor.execute("""
            UPDATE companies
            SET owner_id = COALESCE(created_by, %s::uuid)
        """, (fallback_id,))
        print(f"Updated companies owner_id. Rows affected: {cursor.rowcount}", flush=True)
        
        cursor.execute("SELECT COUNT(*) FROM companies WHERE owner_id IS NULL")
        unassigned_comp = cursor.fetchone()[0]
        print(f"Unassigned companies remaining: {unassigned_comp}", flush=True)
        
        cursor.execute("""
            SELECT count(*) FROM companies c
            WHERE c.created_by IS NOT NULL AND c.owner_id = c.created_by
        """)
        matched_comp = cursor.fetchone()[0]
        cursor.execute("SELECT count(*) FROM companies")
        total_comp = cursor.fetchone()[0]
        print(f"Companies matching created_by: {matched_comp}/{total_comp}", flush=True)
        
        # 3. Sync Contacts (owner_id = created_by or fallback)
        print("\n=== 2. SYNCING CONTACTS ===", flush=True)
        cursor.execute("""
            UPDATE contacts
            SET owner_id = COALESCE(created_by, %s::uuid)
        """, (fallback_id,))
        print(f"Updated contacts owner_id. Rows affected: {cursor.rowcount}", flush=True)
        
        cursor.execute("SELECT COUNT(*) FROM contacts WHERE owner_id IS NULL")
        unassigned_contacts = cursor.fetchone()[0]
        print(f"Unassigned contacts remaining: {unassigned_contacts}", flush=True)
        
        cursor.execute("""
            SELECT count(*) FROM contacts c
            WHERE c.created_by IS NOT NULL AND c.owner_id = c.created_by
        """)
        matched_contacts = cursor.fetchone()[0]
        cursor.execute("SELECT count(*) FROM contacts")
        total_contacts = cursor.fetchone()[0]
        print(f"Contacts matching created_by: {matched_contacts}/{total_contacts}", flush=True)
        
        # 4. Sync Deals (deal_owner_id = created_by or fallback)
        print("\n=== 3. SYNCING DEALS ===", flush=True)
        cursor.execute("""
            UPDATE deals
            SET deal_owner_id = COALESCE(created_by, %s::uuid)
        """, (fallback_id,))
        print(f"Updated deals deal_owner_id. Rows affected: {cursor.rowcount}", flush=True)
        
        cursor.execute("SELECT COUNT(*) FROM deals WHERE deal_owner_id IS NULL")
        unassigned_deals = cursor.fetchone()[0]
        print(f"Unassigned deals remaining: {unassigned_deals}", flush=True)
        
        cursor.execute("""
            SELECT count(*) FROM deals d
            WHERE d.created_by IS NOT NULL AND d.deal_owner_id = d.created_by
        """)
        matched_deals = cursor.fetchone()[0]
        cursor.execute("SELECT count(*) FROM deals")
        total_deals = cursor.fetchone()[0]
        print(f"Deals matching created_by: {matched_deals}/{total_deals}", flush=True)
        
        # 5. Populate record_owner_history for records missing initial history
        print("\n=== 4. ENSURING INITIAL RECORD OWNER HISTORY ===", flush=True)
        
        # Companies history
        cursor.execute("""
            INSERT INTO record_owner_history (
                id, object_type, record_id, previous_owner_id, new_owner_id, changed_by, change_reason, created_at
            )
            SELECT
                gen_random_uuid(),
                'COMPANY',
                c.id,
                NULL,
                c.owner_id,
                COALESCE(c.created_by, %s::uuid),
                'Initial record ownership assignment (matching creator)',
                COALESCE(c.created_at, CURRENT_TIMESTAMP)
            FROM companies c
            WHERE c.owner_id IS NOT NULL
            AND NOT EXISTS (
                SELECT 1 FROM record_owner_history roh
                WHERE roh.object_type = 'COMPANY' AND roh.record_id = c.id
            )
        """, (fallback_id,))
        print(f"Inserted {cursor.rowcount} initial history records for Companies.", flush=True)
        
        # Contacts history
        cursor.execute("""
            INSERT INTO record_owner_history (
                id, object_type, record_id, previous_owner_id, new_owner_id, changed_by, change_reason, created_at
            )
            SELECT
                gen_random_uuid(),
                'CONTACT',
                c.id,
                NULL,
                c.owner_id,
                COALESCE(c.created_by, %s::uuid),
                'Initial record ownership assignment (matching creator)',
                COALESCE(c.created_at, CURRENT_TIMESTAMP)
            FROM contacts c
            WHERE c.owner_id IS NOT NULL
            AND NOT EXISTS (
                SELECT 1 FROM record_owner_history roh
                WHERE roh.object_type = 'CONTACT' AND roh.record_id = c.id
            )
        """, (fallback_id,))
        print(f"Inserted {cursor.rowcount} initial history records for Contacts.", flush=True)
        
        # Deals history
        cursor.execute("""
            INSERT INTO record_owner_history (
                id, object_type, record_id, previous_owner_id, new_owner_id, changed_by, change_reason, created_at
            )
            SELECT
                gen_random_uuid(),
                'DEAL',
                d.id,
                NULL,
                d.deal_owner_id,
                COALESCE(d.created_by, %s::uuid),
                'Initial record ownership assignment (matching creator)',
                COALESCE(d.created_at, CURRENT_TIMESTAMP)
            FROM deals d
            WHERE d.deal_owner_id IS NOT NULL
            AND NOT EXISTS (
                SELECT 1 FROM record_owner_history roh
                WHERE roh.object_type = 'DEAL' AND roh.record_id = d.id
            )
        """, (fallback_id,))
        print(f"Inserted {cursor.rowcount} initial history records for Deals.", flush=True)
        
        conn.commit()
        print("\n[OK] TRANSACTION COMMITTED SUCCESSFULLY!", flush=True)
        
        # Summary
        print("\n================ FINAL VERIFICATION ================", flush=True)
        cursor.execute("SELECT count(*) FROM companies WHERE owner_id IS NULL")
        u_comp = cursor.fetchone()[0]
        cursor.execute("SELECT count(*) FROM contacts WHERE owner_id IS NULL")
        u_cont = cursor.fetchone()[0]
        cursor.execute("SELECT count(*) FROM deals WHERE deal_owner_id IS NULL")
        u_deal = cursor.fetchone()[0]
        
        print(f"Total Companies: {total_comp} | Unassigned: {u_comp}", flush=True)
        print(f"Total Contacts:  {total_contacts} | Unassigned: {u_cont}", flush=True)
        print(f"Total Deals:     {total_deals} | Unassigned: {u_deal}", flush=True)
        
        if u_comp == 0 and u_cont == 0 and u_deal == 0:
            print("[SUCCESS] All CRM records have primary owner assigned and synchronized with created person!", flush=True)
        else:
            print("[WARNING] Some records still have unassigned owner!", flush=True)
            
    finally:
        conn.close()
        connector.close()

if __name__ == "__main__":
    run_sync()
