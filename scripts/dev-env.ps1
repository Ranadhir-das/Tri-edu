# Project-local isolated Node 24 LTS + Python 3.14 venv PATH helper (does NOT change Windows global PATH)
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$LocalNodeDir = Join-Path $ProjectRoot ".local\node\node-v24.24.0-win-x64"
$VenvScripts = Join-Path $ProjectRoot "backend\.venv\Scripts"

if (Test-Path $LocalNodeDir) {
    $env:PATH = "$LocalNodeDir;$env:PATH"
}
if (Test-Path $VenvScripts) {
    $env:PATH = "$VenvScripts;$env:PATH"
}
Write-Output "Activated project-local toolchain: Node $(node --version), Python $(python --version)"
