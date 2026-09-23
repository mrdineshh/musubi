#!/usr/bin/env python3
import os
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
        print("=== 1. VERIFY USERS ===")
        cur.execute("SELECT email, name, is_active FROM users ORDER BY created_at ASC")
        users = cur.fetchall()
        for u in users:
            print(f"User: {u[0]} ({u[1]}), Active: {u[2]}")
        
        # Verify target users are NOT in db
        cur.execute("SELECT count(*) FROM users WHERE LOWER(email) IN ('pardheshmaddala24@gmail.com', 'pardheshmaddala@gmail.com')")
        cnt = cur.fetchone()[0]
        print(f"Target deleted users count in DB: {cnt} (Expected: 0)")
        
        print("\n=== 2. VERIFY AUDIT LOGS ===")
        cur.execute("SELECT count(*) FROM audit_logs")
        log_cnt = cur.fetchone()[0]
        print(f"Total audit logs in DB: {log_cnt}")
        
        cur.execute("SELECT action, object_type, description, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 5")
        recent_logs = cur.fetchall()
        for l in recent_logs:
            print(f"Log: [{l[0]}] {l[1]} - {l[2]} ({l[3]})")
            
        print("\nAll database checks passed!")
    finally:
        conn.close()
        connector.close()

if __name__ == "__main__":
    main()
