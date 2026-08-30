# ─── Stage 1: Build ────────────────────────────────────────────────────────────
# Use the official Maven image with JDK 21 to compile and package the application.
FROM maven:3.9-eclipse-temurin-21 AS build

WORKDIR /app

# Copy pom.xml and download dependencies first (layer-cache friendly).
COPY pom.xml .
RUN mvn dependency:go-offline -B

# Copy source and build the fat JAR. Skip tests — they require a live DB.
COPY src ./src
RUN mvn clean package -DskipTests -B

# ─── Stage 2: Runtime ──────────────────────────────────────────────────────────
# Use a slim JRE-only image for the final container — much smaller than the build image.
FROM eclipse-temurin:21-jre-alpine

WORKDIR /app

# Create a non-root user for security best practice.
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

# Copy only the fat JAR from the build stage.
COPY --from=build /app/target/crm-0.0.1-SNAPSHOT.jar app.jar

# Cloud Run injects the PORT env var. application.yml reads it as ${PORT:8080}.
# No PORT is hard-coded here — it is always supplied at runtime.
EXPOSE 8080

# Start the application.
ENTRYPOINT ["java", "-jar", "app.jar"]
