$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $ProjectRoot "scripts\dev-env.ps1")

Set-Location (Join-Path $ProjectRoot "backend")
python manage.py spectacular --validate --fail-on-warn --file (Join-Path $ProjectRoot "packages\api-client\openapi.yaml")

Set-Location $ProjectRoot
pnpm --filter @edtech/api-client generate
Write-Output "OpenAPI 3.1 schema exported and @edtech/api-client TypeScript types regenerated."
