param([int]$Port = 8011, [switch]$Rebuild)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
function Invoke-KrikbuzzStep {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed (exit $LASTEXITCODE)" }
}
$python = Join-Path $PSScriptRoot 'backend\.venv\Scripts\python.exe'
if (!(Test-Path $python)) {
    Invoke-KrikbuzzStep python @('-m','venv','backend\.venv')
    $Rebuild = $true
}
if ($Rebuild) { Invoke-KrikbuzzStep $python @('-m','pip','install','-r','backend\requirements.txt') }
if ($Rebuild -or !(Test-Path frontend\dist\index.html)) {
    Push-Location frontend
    try {
        Invoke-KrikbuzzStep npm.cmd @('ci','--legacy-peer-deps')
        Invoke-KrikbuzzStep npm.cmd @('run','build')
    } finally { Pop-Location }
}
if (!(Test-Path backend\.env)) {
    $key = & $python -c 'import secrets; print(secrets.token_hex(32))'
    "JWT_SECRET_KEY=$key" | Set-Content backend\.env -Encoding ascii
}
if (!$env:MONGODB_DB) { $env:MONGODB_DB = 'krikbuzz_live' }
if (!$env:MONGODB_URI) { $env:MONGODB_URI = 'mongodb://127.0.0.1:27017' }
if ($env:MONGODB_URI -eq 'mongodb://127.0.0.1:27017') {
    $socket = New-Object System.Net.Sockets.TcpClient
    try { $socket.Connect('127.0.0.1',27017) } catch {
        $mongo = Get-ChildItem "$env:ProgramFiles\MongoDB\Server\*\bin\mongod.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
        if (!$mongo) { throw "Start MongoDB with docker compose up -d mongodb, then run this script again." }
        $data = New-Item -ItemType Directory -Force .mongodb-data
        Start-Process -WindowStyle Hidden -FilePath $mongo.FullName -ArgumentList "--dbpath `"$($data.FullName)`" --bind_ip 127.0.0.1 --logpath `"$($data.FullName)\local.log`" --logappend"
        Start-Sleep -Seconds 3
    } finally { $socket.Dispose() }
}
Set-Location backend
Write-Host "Open http://127.0.0.1:$Port/matches/demo after startup. Press Ctrl+C to stop."
Invoke-KrikbuzzStep $python @('-m','uvicorn','app.main:app','--host','127.0.0.1','--port',"$Port")
