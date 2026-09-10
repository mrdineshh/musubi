import sys, os, json, subprocess
import requests
from google.cloud.sql.connector import Connector
import pg8000

FIREBASE_API_KEY = "AIzaSyBFpvo9wYspQMWf74sYutvYw7uRmRXuJ4w"
SIGNUP_URL = f"https://identitytoolkit.googleapis.com/v1/accounts:signUp?key={FIREBASE_API_KEY}"
SIGNIN_URL = f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={FIREBASE_API_KEY}"

BASE_URL = "https://test---econz-crm-backend-xeuhfncoxa-el.a.run.app/api/v1"
DB_PASS = "Econz@2026"
DB_USER = "postgres"
DB_NAME = "econz_crm"
INSTANCE = "testing-pardhesh:asia-south1:econz-crm"

def get_or_create_user(email, password):
    print(f"--> Try sign in as {email}...")
    r = requests.post(SIGNIN_URL, json={"email": email, "password": password, "returnSecureToken": True}, timeout=15)
    if r.status_code != 200:
        print("--> Sign in failed, trying sign up...")
        r = requests.post(SIGNUP_URL, json={"email": email, "password": password, "returnSecureToken": True}, timeout=15)
        if r.status_code != 200:
            print("ERROR: Firebase sign up failed:", r.text)
            sys.exit(1)
    
    token = r.json().get("idToken")
    print(f"    Got token (first 30 chars): {token[:30]}...")
    return token

def ensure_user_in_db_and_admin(token, email):
    # Call backend to ensure user is inserted in DB
    print("--> Triggering user creation in backend DB...")
    r = requests.get(f"{BASE_URL}/companies", headers={"Authorization": f"Bearer {token}"}, timeout=10)
    print("    HTTP", r.status_code)
    
    print("--> Upgrading user to ADMIN in DB via Cloud SQL Connector...")
    connector = Connector()
    def getconn():
        return connector.connect(
            INSTANCE,
            "pg8000",
            user=DB_USER,
            password=DB_PASS,
            db=DB_NAME,
        )
    
    try:
        conn = getconn()
        cursor = conn.cursor()
        
        # Get ADMIN role id
        cursor.execute("SELECT id FROM roles WHERE name = 'ADMIN'")
        row = cursor.fetchone()
        if not row:
            print("    Admin role not found!")
            return
        admin_role_id = row[0]
        
        # Update user
        cursor.execute("UPDATE users SET role_id = %s WHERE email = %s", (admin_role_id, email))
        conn.commit()
        print(f"    Updated user {email} to ADMIN.")
        
        cursor.close()
        conn.close()
    except Exception as e:
        print("    Error updating DB:", e)

if __name__ == "__main__":
    email = "testadmin@econz.net"
    passwd = "TestPassword123"
    phase = "phase2"
    
    token = get_or_create_user(email, passwd)
    ensure_user_in_db_and_admin(token, email)
    
    env = os.environ.copy()
    env["FIREBASE_TOKEN"] = token
    
    print("--> Running test_custom_properties.py")
    result = subprocess.run(
        [sys.executable, "test_custom_properties.py", phase],
        env=env,
        cwd=os.path.dirname(os.path.abspath(__file__))
    )
    sys.exit(result.returncode)
