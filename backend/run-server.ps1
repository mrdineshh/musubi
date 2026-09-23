$dbPass = (gcloud.cmd secrets versions access latest --secret=ECONZ_DB_PASSWORD --project=testing-pardhesh).Trim()
$env:DB_PASSWORD = $dbPass
Write-Host "DB_PASSWORD fetched successfully. Starting Spring Boot..."
mvn spring-boot:run
