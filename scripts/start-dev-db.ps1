$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PgBin = "C:\Program Files\PostgreSQL\18\bin"
$PgData = Join-Path $ProjectRoot ".local\pgdata"
$PgLog = Join-Path $ProjectRoot ".local\postgres.log"

if (-not (Test-Path (Join-Path $PgData "PG_VERSION"))) {
    Write-Error "Local PostgreSQL cluster not initialized at $PgData."
    exit 1
}
& "$PgBin\pg_ctl.exe" -D $PgData -l $PgLog -w start
& "$PgBin\pg_isready.exe" -h 127.0.0.1 -p 5433
