"""
test_custom_properties.py
--------------------------
Diagnostic + validation script for the custom-properties feature.

Phase 1  – Run NOW  → confirms the DB column type bug and reproduces the error.
Phase 2  – Run AFTER redeploy → verifies the full fix end-to-end.

Usage:
    python test_custom_properties.py phase1   # diagnose current state
    python test_custom_properties.py phase2   # validate after redeploy

Set env var FIREBASE_TOKEN to a valid admin Firebase ID token.
Get it from browser DevTools -> Application -> Firebase -> copy idToken
  Windows: $env:FIREBASE_TOKEN='eyJhb...'
"""

import sys
import os
import json
import requests

BASE_URL = "https://test---econz-crm-backend-xeuhfncoxa-el.a.run.app/api/v1"
ADMIN_URL = f"{BASE_URL}/admin"
TOKEN = os.environ.get("FIREBASE_TOKEN", "")

GREEN  = "\033[92m"; RED = "\033[91m"; YELLOW = "\033[93m"
CYAN   = "\033[96m"; RESET = "\033[0m"; BOLD = "\033[1m"

def ok(msg):     print(f"{GREEN}  OK  {msg}{RESET}")
def err(msg):    print(f"{RED}  ERR {msg}{RESET}")
def info(msg):   print(f"{CYAN}  --> {msg}{RESET}")
def warn(msg):   print(f"{YELLOW}  WRN {msg}{RESET}")
def header(msg): print(f"\n{BOLD}{msg}{RESET}\n" + "-"*60)

def hdrs():
    return {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

def check(label, resp, expected=200):
    if resp.status_code == expected:
        ok(f"{label} => HTTP {resp.status_code}")
        return True
    body = ""
    try: body = json.dumps(resp.json())[:500]
    except: body = resp.text[:500]
    err(f"{label} => HTTP {resp.status_code}\n     {body}")
    return False

# --------------------------------------------------------------------------
def phase1():
    header("PHASE 1: Diagnosing enum_options JSONB bug")

    # Health check
    info("Checking backend reachability...")
    try:
        r = requests.get(f"{BASE_URL}/companies", headers=hdrs(), timeout=10)
        ok(f"Backend reachable - HTTP {r.status_code}")
    except Exception as e:
        err(f"Cannot reach backend: {e}"); return

    # Test creating a TEXT property (enum_options=null)
    header("Test A: TEXT property (enum_options omitted)")
    r = requests.post(f"{ADMIN_URL}/properties", headers=hdrs(), timeout=10, json={
        "entityType": "COMPANY", "label": "Diag Text Prop", "dataType": "TEXT",
        "isRequired": False, "displayOrder": 99
    })
    if r.status_code == 201:
        pid = r.json().get("data", {}).get("id")
        warn("TEXT property CREATED (null enum_options skipped the bug)")
        if pid:
            requests.delete(f"{ADMIN_URL}/properties/{pid}", headers=hdrs())
            info(f"Cleaned up {pid}")
    else:
        body = ""
        try: body = json.dumps(r.json())
        except: body = r.text
        if "jsonb" in body.lower() or "character varying" in body.lower():
            err(f"CONFIRMED BUG: jsonb cast error even for TEXT property")
        else:
            err(f"HTTP {r.status_code}: {body[:300]}")

    # Test creating an ENUM property (enum_options=["A","B","C"])
    header("Test B: ENUM property (enum_options=['A','B','C']) - the main bug trigger")
    r = requests.post(f"{ADMIN_URL}/properties", headers=hdrs(), timeout=10, json={
        "entityType": "DEAL", "label": "Diag Enum Prop", "dataType": "ENUM",
        "enumOptions": ["Alpha", "Beta", "Gamma"],
        "isRequired": False, "displayOrder": 99
    })
    if r.status_code == 201:
        pid = r.json().get("data", {}).get("id")
        warn("ENUM property CREATED - bug may already be fixed or not active")
        if pid: requests.delete(f"{ADMIN_URL}/properties/{pid}", headers=hdrs())
    else:
        body = ""
        try: body = json.dumps(r.json())
        except: body = r.text
        if "jsonb" in body.lower() or "character varying" in body.lower():
            err("CONFIRMED BUG: ENUM property fails with PostgreSQL jsonb cast error")
            print(f"     {body[:400]}")
        else:
            err(f"HTTP {r.status_code}: {body[:300]}")

    print(f"\n{CYAN}Phase 1 done. Apply the code fix, redeploy, then run: phase2{RESET}\n")


# --------------------------------------------------------------------------
def phase2():
    header("PHASE 2: Validating the fix after redeploy")
    created = []

    # 1: TEXT property
    header("Test 1: Create TEXT property")
    r = requests.post(f"{ADMIN_URL}/properties", headers=hdrs(), timeout=10, json={
        "entityType": "COMPANY", "label": "Account Region", "dataType": "TEXT",
        "isRequired": False, "description": "Geographic region", "displayOrder": 1
    })
    if check("Create TEXT property", r, 201):
        d = r.json()["data"]
        ok(f"id={d['id']}  internalName={d['internalName']}")
        created.append(d["id"])

    # 2: ENUM property - main bug
    header("Test 2: Create ENUM property (was the bug)")
    r = requests.post(f"{ADMIN_URL}/properties", headers=hdrs(), timeout=10, json={
        "entityType": "DEAL", "label": "Deal Priority", "dataType": "ENUM",
        "enumOptions": ["Low", "Medium", "High", "Critical"],
        "isRequired": True, "description": "Priority tier", "displayOrder": 2
    })
    if check("Create ENUM property", r, 201):
        d = r.json()["data"]
        if d.get("enumOptions") == ["Low", "Medium", "High", "Critical"]:
            ok(f"enumOptions round-tripped correctly: {d['enumOptions']}")
        else:
            err(f"enumOptions mismatch: {d.get('enumOptions')}")
        created.append(d["id"])

    # 3: BOOLEAN property
    header("Test 3: Create BOOLEAN property")
    r = requests.post(f"{ADMIN_URL}/properties", headers=hdrs(), timeout=10, json={
        "entityType": "CONTACT", "label": "Is Decision Maker", "dataType": "BOOLEAN",
        "isRequired": False, "displayOrder": 3
    })
    if check("Create BOOLEAN property", r, 201):
        created.append(r.json()["data"]["id"])

    # 4: List all
    header("Test 4: List all properties")
    r = requests.get(f"{ADMIN_URL}/properties", headers=hdrs(), timeout=10)
    if check("GET /admin/properties", r, 200):
        ok(f"Returned {len(r.json()['data'])} properties")

    # 5: Update ENUM options
    if len(created) >= 2:
        header("Test 5: Update ENUM options")
        r = requests.patch(f"{ADMIN_URL}/properties/{created[1]}", headers=hdrs(), timeout=10,
                           json={"enumOptions": ["Low", "Medium", "High", "Critical", "Blocker"]})
        if check("PATCH enumOptions", r, 200):
            ok(f"Updated: {r.json()['data'].get('enumOptions')}")

    # Cleanup
    header("Cleanup")
    for pid in created:
        r = requests.delete(f"{ADMIN_URL}/properties/{pid}", headers=hdrs(), timeout=10)
        if r.status_code == 200: ok(f"Deleted {pid}")
        else: warn(f"Could not delete {pid}")

    # Summary
    header("SUMMARY")
    if len(created) == 3:
        ok("All 3 property types created and verified - BUG IS FIXED")
    else:
        err(f"Only {len(created)}/3 properties created - check errors above")


# --------------------------------------------------------------------------
if __name__ == "__main__":
    if not TOKEN:
        print(f"{RED}ERROR: Set FIREBASE_TOKEN env var to a valid admin Firebase ID token{RESET}")
        print("  Get it: Browser DevTools -> Network -> any API request -> Authorization header (remove 'Bearer ')")
        print("  Windows PowerShell: $env:FIREBASE_TOKEN='eyJhb...'")
        sys.exit(1)

    cmd = sys.argv[1] if len(sys.argv) > 1 else "phase1"
    if cmd == "phase1":   phase1()
    elif cmd == "phase2": phase2()
    else: print("Usage: python test_custom_properties.py [phase1|phase2]")
