import os
import sys
import json
import random
import time
from datetime import datetime, timedelta

try:
    import requests
    from faker import Faker
except ImportError:
    print("Please install required packages:")
    print("pip install requests faker")
    sys.exit(1)

# Initialize Faker with Indian locale
fake = Faker('en_IN')

BASE_URL = "http://localhost:8080/api/v1"
HEADERS = {
    "Authorization": "Bearer test-token",
    "Content-Type": "application/json"
}

# Constants based on CRM Enums
INDUSTRIES = [
    "Information Technology and Services", "Computer Software", "Financial Services", 
    "Hospital & Health Care", "Manufacturing", "Retail", "Telecommunications", 
    "Logistics and Supply Chain", "Education Management", "Construction", 
    "Automotive", "Pharmaceuticals", "Management Consulting", "Oil & Energy",
    "Real Estate", "Consumer Goods", "Accounting", "Airlines/Aviation", "Banking"
]
COMPANY_TYPES = ["Prospect", "Partner", "Reseller", "Vendor", "Other"]
LIFECYCLE_STAGES = ["Lead", "Opportunity", "Customer", "Evangelist", "Other"]
PIPELINES = ["Sales Pipeline"]
DEAL_STAGES = [
    "Appointment Scheduled", "Qualified to Buy", "Presentation Scheduled", 
    "Decision Maker Bought-In", "Contract Sent", "Closed Won", "Closed Lost"
]
DEAL_TYPES = ["New Business", "Existing Business"]
CURRENCIES = ["INR"]

# Indian Data Generators
CITIES = [
    "Mumbai", "Pune", "Bengaluru", "Hyderabad", "Chennai", "Delhi", "Gurugram", 
    "Noida", "Ahmedabad", "Jaipur", "Kolkata", "Kochi", "Visakhapatnam", 
    "Chandigarh", "Lucknow", "Indore", "Surat", "Bhopal", "Patna", "Ludhiana"
]

STATES = {
    "Mumbai": "Maharashtra", "Pune": "Maharashtra", 
    "Bengaluru": "Karnataka", 
    "Hyderabad": "Telangana",
    "Chennai": "Tamil Nadu",
    "Delhi": "Delhi",
    "Gurugram": "Haryana",
    "Noida": "Uttar Pradesh", "Lucknow": "Uttar Pradesh",
    "Ahmedabad": "Gujarat", "Surat": "Gujarat",
    "Jaipur": "Rajasthan",
    "Kolkata": "West Bengal",
    "Kochi": "Kerala",
    "Visakhapatnam": "Andhra Pradesh",
    "Chandigarh": "Chandigarh",
    "Indore": "Madhya Pradesh", "Bhopal": "Madhya Pradesh",
    "Patna": "Bihar",
    "Ludhiana": "Punjab"
}

COMPANY_SUFFIXES = ["Technologies", "Solutions", "Enterprises", "Industries", "Group", "Services", "Consulting", "Private Limited", "Ventures"]

def generate_company_data():
    base_name = fake.company().replace(" Ltd", "").replace(" PLC", "").replace(" Inc", "").split(',')[0]
    suffix = random.choice(COMPANY_SUFFIXES)
    company_name = f"{base_name} {suffix}"
    domain = company_name.lower().replace(" ", "").replace(".", "") + ".in"
    city = random.choice(CITIES)
    
    return {
        "companyName": company_name,
        "domain": domain,
        "website": f"https://www.{domain}",
        "industry": random.choice(INDUSTRIES),
        "numberOfEmployees": random.randint(10, 5000),
        "annualRevenue": round(random.uniform(1000000, 500000000), 2),
        "phone": f"+91{fake.numerify('##########')}",
        "address": fake.street_address(),
        "city": city,
        "stateRegion": STATES[city],
        "countryRegion": "India",
        "postalCode": fake.postcode(),
        "companyType": random.choice(COMPANY_TYPES),
        "lifecycleStage": random.choice(LIFECYCLE_STAGES),
        "description": fake.catch_phrase(),
        "linkedinCompanyPage": f"https://linkedin.com/company/{domain.split('.')[0]}"
    }

def generate_contact_data(company_id, company_city):
    first_name = fake.first_name()
    last_name = fake.last_name()
    email = f"{first_name.lower()}.{last_name.lower()}@{fake.domain_word()}.in"
    
    return {
        "firstName": first_name,
        "lastName": last_name,
        "email": email,
        "phone": f"+91{fake.numerify('##########')}",
        "mobilePhone": f"+91{fake.numerify('##########')}",
        "jobTitle": fake.job(),
        "companyId": company_id,
        "lifecycleStage": random.choice(LIFECYCLE_STAGES),
        "address": fake.street_address(),
        "city": company_city,
        "stateRegion": STATES[company_city],
        "country": "India",
        "postalCode": fake.postcode(),
        "timeZone": "Asia/Kolkata"
    }

def generate_deal_data(company_id, contact_ids):
    deal_name = f"{fake.bs().title()} Project"
    # Choose 1 to min(3, len(contact_ids)) contacts for this deal
    num_contacts = random.randint(1, min(3, len(contact_ids)))
    selected_contacts = random.sample(contact_ids, num_contacts)
    
    close_date = (datetime.now() + timedelta(days=random.randint(10, 180))).strftime("%Y-%m-%d")
    
    return {
        "dealName": deal_name,
        "companyId": company_id,
        "contactIds": selected_contacts,
        "amount": round(random.uniform(50000, 5000000), 2),
        "pipeline": random.choice(PIPELINES),
        "dealStage": random.choice(DEAL_STAGES),
        "closeDate": close_date,
        "dealType": random.choice(DEAL_TYPES),
        "forecastAmount": round(random.uniform(50000, 5000000), 2),
        "currency": "INR",
        "description": fake.text(max_nb_chars=200)
    }

def delete_all(entity_name, endpoint):
    print(f"\nFetching existing {entity_name}...")
    items = []
    page = 0
    while True:
        resp = requests.get(f"{BASE_URL}{endpoint}?page={page}&size=100", headers=HEADERS)
        if resp.status_code != 200:
            print(f"Failed to fetch {entity_name}: {resp.status_code} - {resp.text}")
            break
        data = resp.json().get('data', {})
        content = data.get('content', [])
        if not content:
            break
        items.extend(content)
        page += 1
    
    if not items:
        print(f"No {entity_name} found to delete.")
        return

    print(f"Deleting {len(items)} {entity_name}...")
    for item in items:
        resp = requests.delete(f"{BASE_URL}{endpoint}/{item['id']}", headers=HEADERS)
        if resp.status_code not in [200, 204]:
            print(f"Failed to delete {entity_name} {item['id']}: {resp.status_code} - {resp.text}")
            sys.exit(1)
    print(f"Successfully deleted all {entity_name}.")

def main():
    print("==================================================")
    print("STEP 1: DELETING EXISTING DATA")
    print("==================================================")
    
    delete_all("Deals", "/deals")
    delete_all("Contacts", "/contacts")
    delete_all("Companies", "/companies")

    # Tracking IDs
    created_companies = {}
    created_contacts = {}
    created_deals = []

    print("\n==================================================")
    print("STEP 2: CREATING COMPANIES")
    print("==================================================")
    for i in range(100):
        data = generate_company_data()
        resp = requests.post(f"{BASE_URL}/companies", json=data, headers=HEADERS)
        if resp.status_code not in [200, 201]:
            print(f"Failed to create company {data['companyName']}: {resp.status_code} - {resp.text}")
            sys.exit(1)
        company_id = resp.json()['data']['id']
        created_companies[company_id] = data
        if (i + 1) % 10 == 0:
            print(f"Created {i + 1}/100 companies...")

    print("\n==================================================")
    print("STEP 3: CREATING CONTACTS")
    print("==================================================")
    company_ids = list(created_companies.keys())
    # Distribute ~150 contacts non-uniformly
    num_contacts = 150
    company_contact_map = {cid: [] for cid in company_ids}
    
    for i in range(num_contacts):
        # Weighted random choice so some companies get more contacts
        weights = [random.randint(1, 10) for _ in company_ids]
        company_id = random.choices(company_ids, weights=weights, k=1)[0]
        company_data = created_companies[company_id]
        
        data = generate_contact_data(company_id, company_data['city'])
        resp = requests.post(f"{BASE_URL}/contacts", json=data, headers=HEADERS)
        if resp.status_code not in [200, 201]:
            print(f"Failed to create contact {data['email']}: {resp.status_code} - {resp.text}")
            sys.exit(1)
            
        contact_id = resp.json()['data']['id']
        created_contacts[contact_id] = data
        company_contact_map[company_id].append(contact_id)
        if (i + 1) % 25 == 0:
            print(f"Created {i + 1}/{num_contacts} contacts...")

    print("\n==================================================")
    print("STEP 4: CREATING DEALS")
    print("==================================================")
    # Target 150-200 Deals
    num_deals = random.randint(150, 200)
    # Only companies with contacts can have deals
    eligible_companies = [cid for cid, cids in company_contact_map.items() if len(cids) > 0]
    
    for i in range(num_deals):
        company_id = random.choice(eligible_companies)
        available_contacts = company_contact_map[company_id]
        
        data = generate_deal_data(company_id, available_contacts)
        resp = requests.post(f"{BASE_URL}/deals", json=data, headers=HEADERS)
        if resp.status_code not in [200, 201]:
            print(f"Failed to create deal {data['dealName']}: {resp.status_code} - {resp.text}")
            sys.exit(1)
            
        deal_id = resp.json()['data']['id']
        created_deals.append(deal_id)
        if (i + 1) % 25 == 0:
            print(f"Created {i + 1}/{num_deals} deals...")

    print("\n==================================================")
    print("FINAL VERIFICATION SUMMARY")
    print("==================================================")
    print(f"Companies created: {len(created_companies)}")
    print(f"Contacts created: {len(created_contacts)}")
    print(f"Deals created: {len(created_deals)}")
    print("\nVerification checks:")
    print("- Every Contact has a Company (Enforced by API)")
    print("- Every Deal has a Company (Enforced by API)")
    print("- Every Deal has at least one Contact (Enforced by script/API)")
    print("- Every Deal Contact belongs to the Deal's Company (Enforced by script selection)")
    print("- All records were created successfully through the REST API")

    # Save IDs to JSON
    output_data = {
        "companies": list(created_companies.keys()),
        "contacts": list(created_contacts.keys()),
        "deals": created_deals
    }
    with open("seeded_data_ids.json", "w") as f:
        json.dump(output_data, f, indent=2)
    print("\nSaved created record IDs to seeded_data_ids.json")

if __name__ == "__main__":
    main()
