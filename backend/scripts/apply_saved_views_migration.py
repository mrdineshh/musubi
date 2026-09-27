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
    cmd = ["gcloud.cmd", "secrets", "versions", "access", "latest",
           "--secret=ECONZ_DB_PASSWORD", f"--project={PROJECT_ID}"]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True, shell=True)
    return res.stdout.strip()

def split_sql_statements(sql: str) -> list[str]:
    statements = []
    current = []
    in_quote = False
    in_dollar = False
    dollar_tag = ""
    in_line_comment = False
    
    i = 0
    while i < len(sql):
        c = sql[i]
        
        # Handle dollar quoting ($$ or $tag$)
        if not in_quote and not in_line_comment and c == '$':
            # Check if this is the start/end of a dollar quote
            rest = sql[i:]
            if rest.startswith("$$"):
                if in_dollar and dollar_tag == "$$":
                    in_dollar = False
                    dollar_tag = ""
                elif not in_dollar:
                    in_dollar = True
                    dollar_tag = "$$"
                current.append("$$")
                i += 2
                continue
        
        # Handle line comment
        if not in_quote and not in_dollar and c == '-' and i + 1 < len(sql) and sql[i+1] == '-':
            in_line_comment = True
            i += 2
            continue
        if in_line_comment:
            if c == '\n':
                in_line_comment = False
            i += 1
            continue
            
        # Handle string literal
        if not in_dollar and c == "'":
            if in_quote and i + 1 < len(sql) and sql[i+1] == "'":
                current.append("''")
                i += 2
                continue
            in_quote = not in_quote
            current.append(c)
            i += 1
            continue
            
        if c == ';' and not in_quote and not in_dollar:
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

def execute_sql_file(cur, filepath):
    with open(filepath, "r", encoding="utf-8") as f:
        content = f.read()
    stmts = split_sql_statements(content)
    for s in stmts:
        s_clean = s.strip()
        if s_clean:
            first_line = s_clean.split("\n")[0][:80]
            print(f"  -> Executing: {first_line}...")
            cur.execute(s_clean)

def main():
    print("Fetching DB password...")
    db_password = get_db_password()
    print("Connecting to Cloud SQL instance...")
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
        res_dir = os.path.join(os.path.dirname(__file__), "..", "src", "main", "resources")
        v20_path = os.path.join(res_dir, "V20__saved_views.sql")
        v21_path = os.path.join(res_dir, "V21__saved_views_seed.sql")

        print("Executing V20__saved_views.sql...")
        execute_sql_file(cur, v20_path)
        print("V20 applied successfully.")

        print("Executing V21__saved_views_seed.sql...")
        execute_sql_file(cur, v21_path)
        print("V21 applied successfully.")

        cur.execute("SELECT count(*) FROM crm_views")
        print(f"Total views in crm_views table: {cur.fetchone()[0]}")
    finally:
        conn.close()
        connector.close()

if __name__ == "__main__":
    main()
