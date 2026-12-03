$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $repoRoot 'backend'
$frontend = Join-Path $repoRoot 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'
$backendProcess = $null
$ownsBackend = $false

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
    if (-not (Test-Path (Join-Path $backend '.venv\Lib\site-packages\fastapi'))) {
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

    try {
        $health = Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 2
        if ($health.status -ne 'ok') { throw 'An unexpected service is already using port 8000.' }
        Write-Host 'Using the backend already running on port 8000.'
    }
    catch {
        if ($_.Exception.Message -like 'An unexpected service*') { throw }
        $log = Join-Path $backend 'logs'
        New-Item -ItemType Directory -Force -Path $log | Out-Null
        $backendProcess = Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','app:app','--host','127.0.0.1','--port','8000') -WorkingDirectory $backend -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $log 'api.stdout.log') -RedirectStandardError (Join-Path $log 'api.stderr.log')
        $ownsBackend = $true
        $ready = $false
        for ($attempt = 0; $attempt -lt 40; $attempt++) {
            Start-Sleep -Milliseconds 500
            if ($backendProcess.HasExited) { break }
            try {
                $health = Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 2
                if ($health.status -eq 'ok') { $ready = $true; break }
            } catch { }
        }
        if (-not $ready) {
            $detail = Get-Content (Join-Path $log 'api.stderr.log') -Tail 30 -ErrorAction SilentlyContinue
            if ($backendProcess -and -not $backendProcess.HasExited) { Stop-Process -Id $backendProcess.Id -Force }
            throw "FastAPI did not become ready. See backend\logs\api.stderr.log. $($detail -join ' ')"
        }
    }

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
        Write-Host "InternTrack API is healthy at http://127.0.0.1:8000/api/health"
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
