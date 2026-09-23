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
        cur.execute("SELECT id, email, name, is_active, role_id FROM users")
        users = cur.fetchall()
        print("ALL USERS IN DB:")
        for u in users:
            print(u)
        
        target_emails = ['pardheshmaddala24@gmail.com', 'pardheshmaddala@gmail.com']
        cur.execute("SELECT id, email FROM users WHERE LOWER(email) IN (%s, %s)", (target_emails[0], target_emails[1]))
        target_users = cur.fetchall()
        print("\nTARGET USERS TO DELETE:")
        for tu in target_users:
            u_id, u_email = tu
            print(f"User: {u_email}, ID: {u_id}")
            
            # Check foreign key references across all tables
            cur.execute("""
                SELECT
                    tc.table_name, 
                    kcu.column_name,
                    ccu.table_name AS foreign_table_name,
                    ccu.column_name AS foreign_column_name 
                FROM 
                    information_schema.table_constraints AS tc 
                    JOIN information_schema.key_column_usage AS kcu
                      ON tc.constraint_name = kcu.constraint_name
                      AND tc.table_schema = kcu.table_schema
                    JOIN information_schema.constraint_column_usage AS ccu
                      ON ccu.constraint_name = tc.constraint_name
                      AND ccu.table_schema = tc.table_schema
                WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'users';
            """)
            fks = cur.fetchall()
            for fk in fks:
                tbl, col, _, _ = fk
                try:
                    cur.execute(f"SELECT COUNT(*) FROM {tbl} WHERE {col} = %s", (u_id,))
                    cnt = cur.fetchone()[0]
                    if cnt > 0:
                        print(f"   -> Referenced in {tbl}.{col}: {cnt} rows")
                except Exception as e:
                    print(f"   -> Error checking {tbl}.{col}: {e}")
    finally:
        conn.close()
        connector.close()

if __name__ == "__main__":
    main()
