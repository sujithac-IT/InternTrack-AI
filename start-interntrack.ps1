$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $repoRoot 'backend'
$frontend = Join-Path $repoRoot 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'
$backendProcess = $null
$ownsBackend = $false

function Test-ApiContract([int]$Port) {
    try {
        $health = Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
        $openApi = Invoke-RestMethod "http://127.0.0.1:$Port/openapi.json" -TimeoutSec 2
        $routes = $openApi.paths.PSObject.Properties.Name
        $requiredRoutes = @('/api/users', '/api/tasks', '/api/submissions', '/api/weekly-reports', '/api/progress', '/api/interns/{intern_id}/case-sheet')
        return $health.status -eq 'ok' -and $openApi.info.version -eq '1.3.0' -and @($requiredRoutes | Where-Object { $_ -notin $routes }).Count -eq 0
    } catch {
        return $false
    }
}

try {
    if (-not (Test-Path $python)) {
        if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
            throw 'Python is not installed. Install Python 3.10 or newer, then run this script again.'
        }
        python -m venv (Join-Path $backend '.venv')
    }
    if (-not (Test-Path (Join-Path $backend '.env'))) {
        Copy-Item (Join-Path $backend '.env.example') (Join-Path $backend '.env')
        $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        $bytes = New-Object byte[] 48
        $random.GetBytes($bytes)
        $random.Dispose()
        $secret = [Convert]::ToBase64String($bytes)
        $envText = Get-Content (Join-Path $backend '.env') -Raw
        $envText = $envText -replace '(?m)^SECRET_KEY=.*$', "SECRET_KEY=$secret"
        Set-Content (Join-Path $backend '.env') $envText -NoNewline
    }
    if (-not (Test-Path (Join-Path $backend '.venv\Lib\site-packages\fastapi')) -or -not (Test-Path (Join-Path $backend '.venv\Lib\site-packages\google\genai'))) {
        Write-Host 'Installing backend packages...'
        & $python -m pip install -r (Join-Path $backend 'requirements.txt')
        if ($LASTEXITCODE -ne 0) { throw 'Backend package installation failed. Check the terminal output and retry.' }
    }
    if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
        Write-Host 'Installing frontend packages...'
        Push-Location $frontend
        try { npm install; if ($LASTEXITCODE -ne 0) { throw 'Frontend package installation failed.' } }
        finally { Pop-Location }
    }

    $apiPort = 8000
    $apiReady = Test-ApiContract $apiPort
    if (-not $apiReady) {
        for ($candidate = 8001; $candidate -le 8030; $candidate++) {
            if (Test-ApiContract $candidate) {
                $apiPort = $candidate
                $apiReady = $true
                break
            }
        }
    }
    if ($apiReady) { Write-Host "Using the compatible backend already running on port $apiPort." }
    else { Write-Host 'Starting this project backend because no compatible API with current progress and case-sheet routes is running.' }

    if (-not $apiReady) {
        $listeners = netstat -ano -p tcp
        while ($listeners | Select-String -Pattern "(^|\s)(0\.0\.0\.0|127\.0\.0\.1|\[::\]):$apiPort\s+.*LISTENING") {
            $apiPort++
        }
        $log = Join-Path $backend 'logs'
        New-Item -ItemType Directory -Force -Path $log | Out-Null
        $stdout = Join-Path $log "api-$apiPort.stdout.log"
        $stderr = Join-Path $log "api-$apiPort.stderr.log"
        $backendProcess = Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','app:app','--host','127.0.0.1','--port',"$apiPort") -WorkingDirectory $backend -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
        $ownsBackend = $true
        $apiReady = $false
        for ($attempt = 0; $attempt -lt 40; $attempt++) {
            Start-Sleep -Milliseconds 500
            if ($backendProcess.HasExited) { break }
            if (Test-ApiContract $apiPort) { $apiReady = $true; break }
        }
        if (-not $apiReady) {
            $detail = Get-Content $stderr -Tail 30 -ErrorAction SilentlyContinue
            if ($backendProcess -and -not $backendProcess.HasExited) { Stop-Process -Id $backendProcess.Id -Force }
            throw "The project API did not become ready with its required routes. See backend\logs\api-$apiPort.stderr.log. $($detail -join ' ')"
        }
    }
    $env:VITE_API_PROXY_TARGET = "http://127.0.0.1:$apiPort"

    $frontendPort = 5173
    $listeners = netstat -ano -p tcp
    while ($listeners | Select-String -Pattern "(^|\s)(0\.0\.0\.0|127\.0\.0\.1|\[::\]):$frontendPort\s+.*LISTENING") {
        $frontendPort++
    }
    Write-Host 'Building the frontend...'
    Push-Location $frontend
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed. Fix the reported build errors and retry.' }
        Write-Host "InternTrack API is healthy at http://127.0.0.1:$apiPort/api/health"
        Write-Host "Starting the full app at http://localhost:$frontendPort"
        npm run preview -- --port $frontendPort
        if ($LASTEXITCODE -ne 0) { throw 'The frontend stopped with an error.' }
    }
    finally { Pop-Location }
}
finally {
    if ($ownsBackend -and $backendProcess -and -not $backendProcess.HasExited) {
        Stop-Process -Id $backendProcess.Id -Force -ErrorAction SilentlyContinue
    }
}

