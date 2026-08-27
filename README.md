# Econz CRM Platform — V1

A web-based CRM platform for managing Companies, Contacts, and Deals.

## Stack
- **Frontend**: React + Vite (port 3000)
- **Backend**: Java 21 + Spring Boot 3 (port 8080)
- **Database**: PostgreSQL on Google Cloud SQL (`testing-pardhesh`)
- **Auth**: Firebase Authentication (Google Sign-In)

## Project Structure
```
Econz_crm/
├── backend/                         # Spring Boot REST API
│   └── src/main/java/com/econz/crm/
│       ├── auth/                    # Firebase token verification, filters
│       ├── company/                 # Company entity, repo, service, controller, dto
│       ├── contact/                 # Contact entity, repo, service, controller, dto
│       ├── deal/                    # Deal entity, repo, service, controller, dto
│       ├── user/                    # CRM user entity & service
│       ├── common/                  # Shared: exceptions, response wrappers, pagination
│       └── CrmApplication.java      # Entry point
├── frontend/                        # React SPA
│   └── src/
│       ├── auth/                    # Firebase config, auth context, login page
│       ├── layouts/                 # MainLayout (sidebar + header)
│       ├── components/              # Shared: DataTable, SearchBar, Pagination, etc.
│       ├── pages/
│       │   ├── companies/
│       │   ├── contacts/
│       │   └── deals/
│       ├── services/api/            # Axios client + API service functions
│       ├── hooks/                   # Custom React hooks
│       ├── types/                   # TypeScript-like JSDoc types
│       └── App.jsx                  # Router + route definitions
└── .gitignore
```

## Getting Started

### Backend
1. Add `firebase-service-account.json` to `backend/src/main/resources/`
2. Update `application.yml` with your Cloud SQL instance connection string
3. Run: `cd backend && mvn spring-boot:run`

### Frontend
1. Update `src/auth/firebase.js` with your Firebase web app config
2. Run: `cd frontend && npm install && npm run dev`
