# Econz CRM Platform — V1

A web-based CRM platform for managing Companies, Contacts, and Deals.

## Stack
- **Frontend**: Angular 21 + TypeScript
- **Backend**: Java 21 + Spring Boot 3.3.0
- **Database**: PostgreSQL on Google Cloud SQL (`testing-pardhesh:asia-south1:econz-crm`)
- **Auth**: Firebase Authentication (Google Sign-In)
- **Deployment**: Google Cloud Run (Frontend & Backend hosted in `asia-south1`)
- **Export**: Google Sheets API

## Deployment Information
Both services are containerized using Docker and deployed to Google Cloud Run.
- **Frontend Image**: `asia.gcr.io/testing-pardhesh/econz-crm-frontend:latest` (Served via Nginx Alpine)
- **Backend Image**: `asia.gcr.io/testing-pardhesh/econz-crm-backend:latest` (Multi-stage Maven build)

## Local Development

### Backend
1. Ensure `firebase-service-account.json` is available or configured via environment variables.
2. Update `backend/src/main/resources/application.yml` with your database credentials (or pass via environment variables).
3. Run:
   ```bash
   cd backend
   mvn spring-boot:run
   ```

### Frontend
1. Ensure your Firebase configuration is present in `src/environments/environment.ts`.
2. Run:
   ```bash
   cd frontend
   npm install --legacy-peer-deps
   npm start
   ```

## Production Architecture Notes
- The backend API accepts cross-origin requests from the deployed frontend URL via Spring Boot CORS configuration.
- Google Sheets export uses the `Google-Access-Token` header (renamed from `X-Google-Access-Token` to bypass Cloud Run's reserved header stripping).
