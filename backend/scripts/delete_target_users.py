#!/usr/bin/env python3
"""
Safely deletes target users:
  1. pardheshmaddala24@gmail.com
  2. pardheshmaddala@gmail.com
Reassigning any owned records to primary admin pardhesh.m@econz.net.
"""

import os
import subprocess
from google.cloud.sql.connector import Connector, IPTypes
import pg8000.dbapi

PROJECT_ID = "testing-pardhesh"
REGION = "asia-south1"
INSTANCE_NAME = "econz-crm"
DB_NAME = "econz_crm"
DB_USER = "postgres"

TARGET_EMAILS = [
    'pardheshmaddala24@gmail.com',
    'pardheshmaddala@gmail.com'
]

def get_db_password():
    pwd = os.environ.get("DB_PASSWORD")
    if pwd and pwd.strip():
        return pwd.strip()
    cmd = ["gcloud", "secrets", "versions", "access", "latest",
           "--secret=ECONZ_DB_PASSWORD", f"--project={PROJECT_ID}"]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True, shell=True)
    return res.stdout.strip()

def main():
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
        cur = conn.cursor()
        
        # 1. Get fallback primary admin ID
        cur.execute("SELECT id, email FROM users WHERE LOWER(email) = 'pardhesh.m@econz.net'")
        row = cur.fetchone()
        if not row:
            raise RuntimeError("Primary admin pardhesh.m@econz.net not found!")
        fallback_admin_id, fallback_admin_email = row
        print(f"Fallback admin: {fallback_admin_email} (ID: {fallback_admin_id})")

        for email in TARGET_EMAILS:
            cur.execute("SELECT id, email, name FROM users WHERE LOWER(email) = LOWER(%s)", (email,))
            u = cur.fetchone()
            if not u:
                print(f"[SKIP] User with email '{email}' not found in database.")
                continue
            
            u_id, u_email, u_name = u
            print(f"\nProcessing deletion for: {u_name} <{u_email}> (ID: {u_id})")

            # Reassign companies
            cur.execute("UPDATE companies SET owner_id = %s WHERE owner_id = %s", (fallback_admin_id, u_id))
            cur.execute("UPDATE companies SET created_by = %s WHERE created_by = %s", (fallback_admin_id, u_id))
            cur.execute("UPDATE companies SET updated_by = %s WHERE updated_by = %s", (fallback_admin_id, u_id))
            
            # Reassign contacts
            cur.execute("UPDATE contacts SET owner_id = %s WHERE owner_id = %s", (fallback_admin_id, u_id))
            cur.execute("UPDATE contacts SET created_by = %s WHERE created_by = %s", (fallback_admin_id, u_id))
            cur.execute("UPDATE contacts SET updated_by = %s WHERE updated_by = %s", (fallback_admin_id, u_id))
            
            # Reassign deals
            cur.execute("UPDATE deals SET deal_owner_id = %s WHERE deal_owner_id = %s", (fallback_admin_id, u_id))
            cur.execute("UPDATE deals SET created_by = %s WHERE created_by = %s", (fallback_admin_id, u_id))
            cur.execute("UPDATE deals SET updated_by = %s WHERE updated_by = %s", (fallback_admin_id, u_id))

            # Reassign owner history
            cur.execute("UPDATE record_owner_history SET new_owner_id = %s WHERE new_owner_id = %s", (fallback_admin_id, u_id))
            cur.execute("UPDATE record_owner_history SET previous_owner_id = %s WHERE previous_owner_id = %s", (fallback_admin_id, u_id))
            cur.execute("UPDATE record_owner_history SET changed_by = %s WHERE changed_by = %s", (fallback_admin_id, u_id))

            # Clean permissions and audit logs
            cur.execute("DELETE FROM user_permissions WHERE user_id = %s OR created_by = %s", (u_id, u_id))
            cur.execute("UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id = %s", (u_id,))

            # Delete the user
            cur.execute("DELETE FROM users WHERE id = %s", (u_id,))
            print(f"[DELETED] Successfully deleted user {u_email} (ID: {u_id}) from users table.")

        conn.commit()
        print("\nAll database operations committed successfully!")

        # Verify current users table
        cur.execute("SELECT id, email, name, is_active FROM users ORDER BY created_at ASC")
        users = cur.fetchall()
        print("\nREMAINING USERS IN DATABASE:")
        for u in users:
            print(f" - {u[1]} ({u[2]}), Active: {u[3]}")

    finally:
        conn.close()
        connector.close()

if __name__ == "__main__":
    main()
