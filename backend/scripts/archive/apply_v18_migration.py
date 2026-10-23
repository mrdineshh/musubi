import os
import re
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

def split_sql_statements(sql: str) -> list[str]:
    statements = []
    current = []
    in_quote = False
    in_line_comment = False
    
    i = 0
    while i < len(sql):
        c = sql[i]
        
        # Handle line comment
        if not in_quote and c == '-' and i + 1 < len(sql) and sql[i+1] == '-':
            in_line_comment = True
            i += 2
            continue
        if in_line_comment:
            if c == '\n':
                in_line_comment = False
            i += 1
            continue
            
        # Handle string literal
        if c == "'":
            if in_quote and i + 1 < len(sql) and sql[i+1] == "'":
                current.append("''")
                i += 2
                continue
            in_quote = not in_quote
            current.append(c)
            i += 1
            continue
            
        if c == ';' and not in_quote:
            stmt = "".join(current).strip()
            if stmt:
                statements.append(stmt)
            current = []
            i += 1
            continue
            
        current.append(c)
        i += 1
        
    last = "".join(current).strip()
    if last:
        statements.append(last)
    return statements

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
    conn.autocommit = True
    try:
        cur = conn.cursor()
        sql_path = os.path.join(os.path.dirname(__file__), "..", "src", "main", "resources", "V18__record_visibility_and_sharing.sql")
        with open(sql_path, "r", encoding="utf-8") as f:
            sql_content = f.read()

        print("Executing V18__record_visibility_and_sharing.sql...")
        clean_stmts = split_sql_statements(sql_content)
        for stmt_clean in clean_stmts:
            if stmt_clean:
                print(f"Executing: {stmt_clean[:60]}...")
                cur.execute(stmt_clean)

        print("V18 Migration applied successfully!")

        # Verify tables exist
        cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('user_visibility_config', 'record_team_access', 'record_user_shares')")
        tables = cur.fetchall()
        print("Created tables:", tables)

        cur.execute("SELECT count(*) FROM user_visibility_config")
        print("User visibility config rows:", cur.fetchone()[0])

    finally:
        conn.close()
        connector.close()

if __name__ == "__main__":
    main()
