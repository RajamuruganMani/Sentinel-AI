$ErrorActionPreference = "Stop"

$project = "sentinel-ci-m107"
$postgresPassword = "validation-only-postgres-password"
$jwtSecret = "validation-only-jwt-secret-at-least-32-bytes"
$adminPassword = "Sentinel-Validation-Admin-2027!"
$developerPassword = "Sentinel-Validation-Developer-2027!"
$viewerPassword = "Sentinel-Validation-Viewer-2027!"
$composeArgs = @("-p", $project, "-f", "compose.yaml", "-f", "compose.ci.yaml")

$env:POSTGRES_DB = "sentinel_validation"
$env:POSTGRES_USER = "sentinel_validation"
$env:POSTGRES_PASSWORD = $postgresPassword
$env:CONTAINER_DATABASE_URL = "postgresql+psycopg://sentinel_validation:${postgresPassword}@postgres:5432/sentinel_validation"
$env:JWT_SECRET = $jwtSecret
$env:JWT_ISSUER = "sentinel-validation"
$env:JWT_AUDIENCE = "sentinel-validation-ui"
$env:COOKIE_SECURE = "false"
$env:SAME_ORIGIN = "http://localhost:13000"
$env:ZERO_COST_MODE = "true"
$env:LLM_PROVIDER = "mock"
$succeeded = $false

try {
    docker compose @composeArgs config --quiet
    if ($LASTEXITCODE -ne 0) { throw "Compose configuration validation failed." }

    docker compose @composeArgs up -d --build
    if ($LASTEXITCODE -ne 0) { throw "Disposable Compose stack failed to start." }

    $healthy = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $api = docker inspect --format "{{.State.Health.Status}}" "${project}-api-1" 2>$null
        $frontend = docker inspect --format "{{.State.Health.Status}}" "${project}-frontend-1" 2>$null
        if ($api -eq "healthy" -and $frontend -eq "healthy") {
            $healthy = $true
            break
        }
        Start-Sleep -Seconds 2
    }
    if (-not $healthy) {
        docker compose @composeArgs ps
        docker compose @composeArgs logs --no-color
        throw "Disposable container healthchecks did not become healthy."
    }

    docker compose @composeArgs exec -T `
        -e "BOOTSTRAP_ADMIN_EMAIL=admin@sentinel.local" `
        -e "BOOTSTRAP_DEVELOPER_EMAIL=developer@sentinel.local" `
        -e "BOOTSTRAP_VIEWER_EMAIL=viewer@sentinel.local" `
        -e "BOOTSTRAP_ADMIN_PASSWORD=$adminPassword" `
        -e "BOOTSTRAP_DEVELOPER_PASSWORD=$developerPassword" `
        -e "BOOTSTRAP_VIEWER_PASSWORD=$viewerPassword" `
        api /app/.venv/bin/python -m scripts.bootstrap_users
    if ($LASTEXITCODE -ne 0) { throw "Disposable account provisioning failed." }

    python "backend/scripts/smoke_compose.py" `
        --base-url "http://127.0.0.1:13000" `
        --origin "http://localhost:13000" `
        --admin-password $adminPassword `
        --developer-password $developerPassword `
        --viewer-password $viewerPassword `
        --fixture "fixtures/scenarios/SC-01/logs.jsonl"
    if ($LASTEXITCODE -ne 0) { throw "Disposable Compose smoke workflow failed." }

    docker compose @composeArgs restart postgres api frontend
    if ($LASTEXITCODE -ne 0) { throw "Disposable Compose restart failed." }
    Start-Sleep -Seconds 5

    $restartedHealthy = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $api = docker inspect --format "{{.State.Health.Status}}" "${project}-api-1" 2>$null
        $frontend = docker inspect --format "{{.State.Health.Status}}" "${project}-frontend-1" 2>$null
        if ($api -eq "healthy" -and $frontend -eq "healthy") {
            $restartedHealthy = $true
            break
        }
        Start-Sleep -Seconds 2
    }
    if (-not $restartedHealthy) { throw "Containers did not become healthy after restart." }

    python "backend/scripts/smoke_compose.py" `
        --base-url "http://127.0.0.1:13000" `
        --origin "http://localhost:13000" `
        --developer-password $developerPassword `
        --verify-persistence
    if ($LASTEXITCODE -ne 0) { throw "Post-restart persistence verification failed." }

    Write-Host "Disposable validation passed."
    $succeeded = $true
}
finally {
    try {
        docker compose @composeArgs down -v --remove-orphans 2>$null | Out-Null
    } catch {
        # Cleanup failures must not mask the validation result.
    }
    if ($succeeded) { exit 0 }
}
