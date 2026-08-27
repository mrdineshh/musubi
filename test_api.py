import requests
import time

BASE_URL = "http://localhost:8080/api/v1"
HEADERS = {
    "Authorization": "Bearer test-token",
    "Content-Type": "application/json"
}

def print_result(step, response):
    status = response.status_code
    if 200 <= status < 300:
        print(f"✅ {step} - Status: {status}")
    else:
        print(f"❌ {step} - Status: {status}")
        print(response.text)

def run_tests():
    print("Starting API Tests...")
    
    # 1. Create Company
    company_data = {
        "companyName": "Test Python Corp",
        "domain": "testpython.com",
        "website": "https://testpython.com",
        "industry": "Technology",
        "numberOfEmployees": 100,
        "annualRevenue": 1500000.00,
        "phone": "+1-555-1234",
        "city": "Austin",
        "countryRegion": "USA",
        "lifecycleStage": "Lead"
    }
    res = requests.post(f"{BASE_URL}/companies", json=company_data, headers=HEADERS)
    print_result("Create Company", res)
    company_id = res.json().get("data", {}).get("id")
    
    if not company_id:
        print("Failed to get Company ID, stopping tests.")
        return

    # 2. Create Contact
    contact_data = {
        "firstName": "John",
        "lastName": "Doe",
        "email": "john.doe@testpython.com",
        "companyId": company_id,
        "jobTitle": "Engineer",
        "phone": "+1-555-9876",
        "lifecycleStage": "Lead"
    }
    res = requests.post(f"{BASE_URL}/contacts", json=contact_data, headers=HEADERS)
    print_result("Create Contact", res)
    contact_id = res.json().get("data", {}).get("id")

    # 3. Create Deal
    deal_data = {
        "dealName": "Python Script Integration",
        "companyId": company_id,
        "contactIds": [contact_id] if contact_id else [],
        "amount": 50000.00,
        "pipeline": "Sales Pipeline",
        "dealStage": "Qualified",
        "closeDate": "2026-12-31",
        "currency": "USD"
    }
    res = requests.post(f"{BASE_URL}/deals", json=deal_data, headers=HEADERS)
    print_result("Create Deal", res)
    deal_id = res.json().get("data", {}).get("id")

    # 4. GET Lists
    res = requests.get(f"{BASE_URL}/companies", headers=HEADERS)
    print_result("GET Companies List", res)
    
    res = requests.get(f"{BASE_URL}/contacts?companyId={company_id}", headers=HEADERS)
    print_result("GET Contacts List with filter", res)

    res = requests.get(f"{BASE_URL}/deals?companyId={company_id}", headers=HEADERS)
    print_result("GET Deals List with filter", res)

    # 5. Nested Relationships
    res = requests.get(f"{BASE_URL}/companies/{company_id}/contacts", headers=HEADERS)
    print_result("GET Company Contacts", res)

    res = requests.get(f"{BASE_URL}/contacts/{contact_id}/company", headers=HEADERS)
    print_result("GET Contact's Company", res)

    if deal_id:
        res = requests.get(f"{BASE_URL}/deals/{deal_id}/contacts", headers=HEADERS)
        print_result("GET Deal's Contacts", res)

    # 6. Test Export
    res = requests.get(f"{BASE_URL}/companies/export", headers=HEADERS)
    if res.status_code == 200 and len(res.content) > 0:
        print("OK Export Companies - Excel file generated")
    else:
        print("Error Export Companies Failed")

    # 7. Cleanup
    if deal_id:
        res = requests.delete(f"{BASE_URL}/deals/{deal_id}", headers=HEADERS)
        print_result("Delete Deal", res)
    
    if contact_id:
        res = requests.delete(f"{BASE_URL}/contacts/{contact_id}", headers=HEADERS)
        print_result("Delete Contact", res)
        
    if company_id:
        res = requests.delete(f"{BASE_URL}/companies/{company_id}", headers=HEADERS)
        print_result("Delete Company", res)

    print("All Tests Completed!")

if __name__ == "__main__":
    print("Waiting for Spring Boot server to start...")
    max_retries = 30
    ready = False
    for i in range(max_retries):
        try:
            res = requests.get(f"{BASE_URL}/companies", headers=HEADERS, timeout=2)
            if res.status_code in [200, 401]:
                print("Server is up!")
                ready = True
                break
        except Exception:
            pass
        time.sleep(1)
        
    if not ready:
        print("Server did not start within 30 seconds.")
        exit(1)
        
    run_tests()
