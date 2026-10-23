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
        print("=== 1. INSPECT CONTACTS ===")
        cur.execute("SELECT id, first_name, last_name, email FROM contacts WHERE email ILIKE '%m.pardhesh%'")
        rows = cur.fetchall()
        for r in rows:
            print(f"Contact ID: {r[0]}, First: '{r[1]}', Last: '{r[2]}', Email: '{r[3]}'")

        print("\n=== 2. INSPECT MEETINGS TITLED 'test meeting' ===")
        cur.execute("SELECT id, title, google_event_id, status, meeting_outcome FROM meetings WHERE title ILIKE '%test meeting%'")
        meetings = cur.fetchall()
        for m in meetings:
            print(f"Meeting ID: {m[0]}, Title: '{m[1]}', GEventId: '{m[2]}', Status: '{m[3]}', Outcome: '{m[4]}'")

        print("\n=== 3. INSPECT ATTENDEES OF OLD 'test meeting' ===")
        cur.execute("SELECT meeting_id, email, display_name, contact_id, crm_user_id FROM meeting_attendees WHERE meeting_id = 'd53ae492-fe41-47bf-813f-bf64efc004a2'")
        attendees = cur.fetchall()
        for a in attendees:
            print(f"Attendee: email='{a[1]}', displayName='{a[2]}', contactId='{a[3]}', crmUserId='{a[4]}'")

    finally:
        conn.close()
        connector.close()

if __name__ == "__main__":
    main()
