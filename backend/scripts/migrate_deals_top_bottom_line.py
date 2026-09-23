#!/usr/bin/env python3
"""
Migrate Deals table:
1. Add top_line and bottom_line columns.
2. Populate top_line from COALESCE(forecast_amount, amount).
3. Populate bottom_line with varied margins (10%, 15%, 20%, 25%) lower than top_line.
4. Drop forecast_amount column.
5. Verify resulting data and column schema.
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

def run_migration():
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
        
        # 1. Add top_line and bottom_line columns if they don't exist
        print("1. Adding top_line and bottom_line columns...", flush=True)
        cursor.execute("ALTER TABLE deals ADD COLUMN IF NOT EXISTS top_line DECIMAL(19,2);")
        cursor.execute("ALTER TABLE deals ADD COLUMN IF NOT EXISTS bottom_line DECIMAL(19,2);")
        conn.commit()
        
        # 2. Check if forecast_amount exists
        cursor.execute("""
            SELECT column_name 
            FROM information_schema.columns 
            WHERE table_name = 'deals' AND column_name = 'forecast_amount';
        """)
        has_forecast = cursor.fetchone() is not None
        print(f"   forecast_amount column present: {has_forecast}", flush=True)
        
        # 3. Populate top_line
        if has_forecast:
            print("2. Populating top_line from COALESCE(forecast_amount, amount)...", flush=True)
            cursor.execute("""
                UPDATE deals
                SET top_line = COALESCE(forecast_amount, amount)
                WHERE top_line IS NULL;
            """)
        else:
            print("2. Populating top_line from amount...", flush=True)
            cursor.execute("""
                UPDATE deals
                SET top_line = amount
                WHERE top_line IS NULL;
            """)
        conn.commit()
        
        # 4. Populate bottom_line
        print("3. Populating bottom_line with varied margins (10%, 15%, 20%, 25%)...", flush=True)
        cursor.execute("""
            UPDATE deals
            SET bottom_line = ROUND(
                top_line * (
                    CASE (abs(hashtext(id::text)) % 4)
                        WHEN 0 THEN 0.10
                        WHEN 1 THEN 0.15
                        WHEN 2 THEN 0.20
                        ELSE 0.25
                    END
                ),
                2
            )
            WHERE bottom_line IS NULL AND top_line IS NOT NULL;
        """)
        conn.commit()
        
        # 5. Drop forecast_amount column if present
        if has_forecast:
            print("4. Dropping forecast_amount column...", flush=True)
            cursor.execute("ALTER TABLE deals DROP COLUMN IF EXISTS forecast_amount;")
            conn.commit()
            
        # 6. Verification
        print("5. Verifying deals table...", flush=True)
        cursor.execute("""
            SELECT column_name, data_type 
            FROM information_schema.columns 
            WHERE table_name = 'deals'
            ORDER BY ordinal_position;
        """)
        cols = cursor.fetchall()
        print("   Current columns in deals:")
        for col in cols:
            print(f"     - {col[0]} ({col[1]})")
            
        cursor.execute("""
            SELECT COUNT(*) AS total,
                   COUNT(top_line) AS with_top_line,
                   COUNT(bottom_line) AS with_bottom_line,
                   COUNT(amount) AS with_amount,
                   COUNT(*) FILTER (WHERE bottom_line >= top_line) AS invalid_bottom_line
            FROM deals;
        """)
        stats = cursor.fetchone()
        print(f"   Deal stats: total={stats[0]}, with_top_line={stats[1]}, with_bottom_line={stats[2]}, with_amount={stats[3]}, invalid_bottom_line={stats[4]}")
        
        cursor.execute("SELECT id, deal_name, amount, top_line, bottom_line FROM deals LIMIT 5;")
        sample = cursor.fetchall()
        print("   Sample 5 deals:")
        for row in sample:
            print(f"     Deal: {row[1]} | Amount: {row[2]} | Top Line: {row[3]} | Bottom Line: {row[4]}")
            
        print("SUCCESS! Deals migration completed successfully.", flush=True)
        
    finally:
        conn.close()
        connector.close()

if __name__ == "__main__":
    run_migration()
