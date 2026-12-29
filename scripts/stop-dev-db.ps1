$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PgBin = "C:\Program Files\PostgreSQL\18\bin"
$PgData = Join-Path $ProjectRoot ".local\pgdata"
& "$PgBin\pg_ctl.exe" -D $PgData -m fast stop
