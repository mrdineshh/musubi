# ─── Stage 1: Build Angular ────────────────────────────────────────────────────
# Use Node 20 LTS to match Angular 21 requirements.
FROM node:20-alpine AS build

WORKDIR /app

# Copy package files and install dependencies (layer-cache friendly).
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --ignore-scripts

# Copy source files and run the production build.
# angular.json fileReplacements swaps environment.ts → environment.prod.ts,
# which sets apiBaseUrl to the Cloud Run backend URL.
COPY . .
RUN npm run build -- --configuration production

# ─── Stage 2: Serve with Nginx ─────────────────────────────────────────────────
# Nginx alpine is very small (~25 MB) and handles the Angular SPA correctly.
FROM nginx:alpine

# Remove the default Nginx config and replace with ours.
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/nginx.conf
COPY security-headers.conf /etc/nginx/security-headers.conf

# Copy the Angular production build output.
# Angular 17+ (@angular/build) outputs to dist/<project-name>/browser/.
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html

# Cloud Run sends traffic to port 8080. nginx.conf listens on 8080.
EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
