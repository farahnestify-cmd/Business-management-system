# Upgrade XAMPP's MySQL (MariaDB 10.4) to a newer MariaDB, keeping every record.
#
# How it works (nothing is deleted):
#   1. Every database is exported to an SQL file, and the rows of each nestify table are counted.
#   2. MySQL is stopped properly, and C:\xampp\mysql is renamed to C:\xampp\mysql-10.4 (the old
#      program and its data stay there, untouched, as a second copy).
#   3. The new MariaDB is unpacked into C:\xampp\mysql with a fresh, empty data folder.
#   4. The export is loaded into it, and the row counts are compared table by table.
#
# Before running:
#   - Download the MariaDB ZIP (Windows, x86_64, "ZIP file") into your Downloads folder.
#   - Close the Nestify window and the XAMPP Control Panel.
#
# Run:       powershell -ExecutionPolicy Bypass -File upgrade-mariadb.ps1
# Undo:      powershell -ExecutionPolicy Bypass -File upgrade-mariadb.ps1 -Rollback

param([switch]$Rollback, [string]$Zip)

$ErrorActionPreference = 'Stop'
# Windows PowerShell 5.1 turns anything a program writes to its error output into a failure when
# 'Stop' is set, even a harmless note. Programs are judged by their exit code instead: every call
# to one goes through a block or function that sets 'Continue' for itself.
$root    = Split-Path -Parent $MyInvocation.MyCommand.Path
$xampp   = 'C:\xampp'
$mysql   = "$xampp\mysql"
$old     = "$xampp\mysql-10.4"
$saveDir = "$xampp\mysql-upgrade-backup"

function Say($text, $colour = 'White') { Write-Host $text -ForegroundColor $colour }
function Fail($text) {
    Say ''
    Say "STOPPED: $text" 'Red'
    if (Test-Path $old) {
        Say 'Nothing is lost: the old MySQL and all its data are in C:\xampp\mysql-10.4.' 'Yellow'
        Say 'To go back to it, run:  powershell -ExecutionPolicy Bypass -File upgrade-mariadb.ps1 -Rollback' 'Yellow'
    }
    exit 1
}

function Test-Port($port) {
    $c = New-Object System.Net.Sockets.TcpClient
    try { $c.Connect('127.0.0.1', $port); return $true } catch { return $false } finally { $c.Close() }
}
function Wait-Until($seconds, [scriptblock]$check) {
    for ($i = 0; $i -lt $seconds; $i++) { if (& $check) { return $true }; Start-Sleep 1 }
    return [bool](& $check)
}
function Test-Running { [bool](Get-Process -Name 'mysqld','mariadbd' -ErrorAction SilentlyContinue) }

function Start-Db {
    Start-Process "$mysql\bin\mysqld.exe" -ArgumentList "--defaults-file=`"$mysql\bin\my.ini`"", '--standalone' `
        -WorkingDirectory $xampp -WindowStyle Hidden
    if (-not (Wait-Until 60 { Test-Port 3306 })) { Fail 'MySQL did not start. See C:\xampp\mysql\data\mysql_error.log' }
}
function Stop-Db {
    $ErrorActionPreference = 'Continue'
    if (-not (Test-Running)) { return }
    & "$mysql\bin\mysqladmin.exe" -u root --connect-timeout=5 shutdown 2>$null | Out-Null
    if (-not (Wait-Until 90 { -not (Test-Running) })) { Fail 'MySQL did not stop by itself. Restart the computer and run this again.' }
}
function Sql($query) {
    $ErrorActionPreference = 'Continue'
    $out = & "$mysql\bin\mysql.exe" -u root -N --default-character-set=utf8mb4 -e $query 2>&1
    if ($LASTEXITCODE -ne 0) { throw ("MySQL said:`r`n" + (($out | ForEach-Object { "$_" }) -join "`r`n")) }
    return $out
}

# ---------- Undo ----------
if ($Rollback) {
    if (-not (Test-Path $old)) { Say 'There is nothing to undo: C:\xampp\mysql-10.4 does not exist.' 'Yellow'; exit 0 }
    Stop-Db
    $failed = "$xampp\mysql-new-" + (Get-Date -Format 'yyyyMMdd-HHmmss')
    if (Test-Path $mysql) { Rename-Item $mysql $failed }
    Rename-Item $old $mysql
    Say 'Back on the old MySQL (10.4). Open Nestify as usual.' 'Green'
    if (Test-Path $failed) { Say "The new one was moved to $failed (you can delete it)." }
    exit 0
}

# ---------- Checks ----------
Say ''
Say '=== Upgrading MySQL (MariaDB) for nestify ===' 'Cyan'

if (Test-Path $old) { Fail 'C:\xampp\mysql-10.4 already exists: the upgrade was already done (or half done). Run with -Rollback first if you want to start over.' }

$launcher = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'nestify\.ps1' }
if ($launcher) { Fail 'Close the Nestify window first, then run this again.' }
if (Get-Process -Name 'xampp-control' -ErrorAction SilentlyContinue) { Fail 'Close the XAMPP Control Panel (Quit), then run this again.' }

if (-not $Zip) {
    $downloads = Join-Path $env:USERPROFILE 'Downloads'
    $Zip = Get-ChildItem $downloads -Filter 'mariadb-*-winx64.zip' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $Zip -or -not (Test-Path $Zip)) { Fail 'No MariaDB ZIP found in Downloads (a file named like mariadb-10.11.x-winx64.zip).' }
if ((Split-Path $Zip -Leaf) -notmatch '^mariadb-(\d+)\.(\d+)\.(\d+)-winx64\.zip$') { Fail "Unexpected file name: $Zip" }
$newVersion = "$($matches[1]).$($matches[2]).$($matches[3])"
if ([int]$matches[1] -eq 10 -and [int]$matches[2] -lt 6) { Fail "MariaDB $newVersion is too old. Download 10.11." }
Say "New version: MariaDB $newVersion" 'Green'

# Database name from .env
$cfg = @{}
foreach ($line in (Get-Content (Join-Path $root '.env') -ErrorAction SilentlyContinue)) {
    if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*)$') { $cfg[$matches[1]] = $matches[2].Trim().Trim('"') }
}
$dbName = if ($cfg['DB_DATABASE']) { $cfg['DB_DATABASE'] } else { 'nestify' }

# ---------- 1. Export ----------
Say ''
Say "1/5  Exporting the databases..." 'Cyan'
if (-not (Test-Running)) { Start-Db }
if (-not (Wait-Until 30 { Test-Port 3306 })) { Fail 'MySQL is not running.' }

$databases = @(Sql "SELECT schema_name FROM information_schema.schemata WHERE schema_name NOT IN ('mysql','information_schema','performance_schema','sys','test')")
if ($databases -notcontains $dbName) { Fail "Database '$dbName' not found." }

$counts = @{}
foreach ($t in @(Sql "SELECT table_name FROM information_schema.tables WHERE table_schema='$dbName' AND table_type='BASE TABLE'")) {
    $counts[$t] = [long](Sql "SELECT COUNT(*) FROM ``$dbName``.``$t``")
}
Say ("     {0} tables in {1}, {2} rows in all." -f $counts.Count, $dbName, ($counts.Values | Measure-Object -Sum).Sum)

New-Item -ItemType Directory -Force -Path $saveDir | Out-Null
$dump = Join-Path $saveDir ("before-upgrade-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sql')
$dumpArgs = @('-u', 'root', '--default-character-set=utf8mb4', '--single-transaction', '--routines', '--triggers',
              '--events', '--hex-blob', '--max-allowed-packet=64M', "--result-file=$dump", '--databases') + $databases
& { $ErrorActionPreference = 'Continue'; & "$mysql\bin\mysqldump.exe" @dumpArgs }
if ($LASTEXITCODE -ne 0) { Fail 'The export failed (nothing was changed).' }
$tail = Get-Content $dump -Tail 3 | Out-String
if ($tail -notmatch 'Dump completed') { Fail 'The export file is incomplete (nothing was changed).' }
Say ("     Saved: $dump  ({0:N1} MB)" -f ((Get-Item $dump).Length / 1MB)) 'Green'

# ---------- 2. Stop and set the old one aside ----------
Say ''
Say '2/5  Stopping MySQL and keeping the old one as C:\xampp\mysql-10.4...' 'Cyan'
Get-Process -Name 'httpd' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Stop-Db
try { Rename-Item $mysql $old } catch { Fail "Could not rename C:\xampp\mysql (is a file in it open?). $_" }

# ---------- 3. Unpack the new one ----------
Say ''
Say "3/5  Unpacking MariaDB $newVersion (this takes a few minutes)..." 'Cyan'
$tmp = "$xampp\mariadb-unpack"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
try {
    Expand-Archive -Path $Zip -DestinationPath $tmp -Force
    $inner = Get-ChildItem $tmp -Directory | Select-Object -First 1
    Move-Item $inner.FullName $mysql
    Remove-Item $tmp -Recurse -Force
} catch { Fail "Could not unpack the ZIP. $_" }

# XAMPP and nestify call the programs by their old names.
$names = @{ 'mysqld' = 'mariadbd'; 'mysql' = 'mariadb'; 'mysqladmin' = 'mariadb-admin'; 'mysqldump' = 'mariadb-dump';
            'mysqlcheck' = 'mariadb-check'; 'mysql_upgrade' = 'mariadb-upgrade'; 'mysql_install_db' = 'mariadb-install-db' }
foreach ($k in $names.Keys) {
    $want = "$mysql\bin\$k.exe"; $have = "$mysql\bin\$($names[$k]).exe"
    if (-not (Test-Path $want) -and (Test-Path $have)) { Copy-Item $have $want }
}
foreach ($k in 'mysqld','mysql','mysqladmin','mysqldump','mysqlcheck','mysql_install_db') {
    if (-not (Test-Path "$mysql\bin\$k.exe")) { Fail "The ZIP has no $k.exe." }
}
# XAMPP's own start/stop helpers
Get-ChildItem $old -File -Filter '*.bat' | ForEach-Object {
    if (-not (Test-Path (Join-Path $mysql $_.Name))) { Copy-Item $_.FullName $mysql }
}

$ini = @'
[client]
port=3306
default-character-set=utf8mb4

[mysqld]
port=3306
basedir="C:/xampp/mysql"
datadir="C:/xampp/mysql/data"
tmpdir="C:/xampp/tmp"
pid_file="mysql.pid"
log_error="mysql_error.log"
plugin_dir="C:/xampp/mysql/lib/plugin/"
character-set-server=utf8mb4
collation-server=utf8mb4_general_ci
max_allowed_packet=64M
innodb_buffer_pool_size=128M
innodb_log_file_size=48M
innodb_flush_log_at_trx_commit=1
sql_mode=NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION
log_bin_trust_function_creators=1

[mysqldump]
max_allowed_packet=64M
'@
Set-Content -Path "$mysql\bin\my.ini" -Value $ini -Encoding ASCII
if (-not (Test-Path "$xampp\tmp")) { New-Item -ItemType Directory -Path "$xampp\tmp" | Out-Null }

& { $ErrorActionPreference = 'Continue'; & "$mysql\bin\mysql_install_db.exe" "--datadir=$mysql\data" }
if ($LASTEXITCODE -ne 0 -or -not (Test-Path "$mysql\data\mysql")) { Fail 'Could not create the new data folder.' }

# ---------- 4. Load the data ----------
Say ''
Say '4/5  Starting the new MariaDB and loading the data...' 'Cyan'
Start-Db
try {
    foreach ($h in '127.0.0.1', '::1') {
        Sql "CREATE USER IF NOT EXISTS 'root'@'$h'; GRANT ALL PRIVILEGES ON *.* TO 'root'@'$h' WITH GRANT OPTION;" | Out-Null
    }
    $source = $dump -replace '\\', '/'
    # "source" is a command of the mysql program itself: it must be alone, not after a ";".
    Sql "source $source" | Out-Null
    Sql "CREATE USER IF NOT EXISTS 'pma'@'localhost'; GRANT ALL PRIVILEGES ON ``phpmyadmin``.* TO 'pma'@'localhost';" | Out-Null
    $user = $cfg['DB_USERNAME']
    if ($user -and $user -ne 'root') {
        $pw = ($cfg['DB_PASSWORD'] -replace "'", "''")
        foreach ($h in 'localhost', '127.0.0.1') {
            Sql "CREATE USER IF NOT EXISTS '$user'@'$h' IDENTIFIED BY '$pw'; GRANT ALL PRIVILEGES ON ``$dbName``.* TO '$user'@'$h';" | Out-Null
        }
    }
    Sql 'FLUSH PRIVILEGES;' | Out-Null
} catch { Fail "Loading the data failed. $_" }

# ---------- 5. Compare ----------
Say ''
Say '5/5  Checking every table...' 'Cyan'
$bad = 0
foreach ($t in $counts.Keys) {
    try { $n = [long](Sql "SELECT COUNT(*) FROM ``$dbName``.``$t``") } catch { $n = -1 }
    if ($n -ne $counts[$t]) { Say "     $t : before $($counts[$t]), now $n" 'Red'; $bad++ }
}
if ($bad) { Fail "$bad table(s) differ." }
Say ("     All {0} tables match, row for row." -f $counts.Count) 'Green'

Push-Location $root
& { $ErrorActionPreference = 'Continue'; & "$xampp\php\php.exe" artisan migrate --force }
Pop-Location

Stop-Db
Say ''
Say "Done: nestify now runs on MariaDB $newVersion." 'Green'
Say 'Open Nestify from the desktop as usual.'
Say 'The old MySQL stays in C:\xampp\mysql-10.4 and the export in C:\xampp\mysql-upgrade-backup.'
Say 'After a week or two without problems you can delete both.'
