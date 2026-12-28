# nestify: one small window that starts the system and stops it safely.
#
#   Open it  -> MySQL and Apache start (if they are not already running) and the site opens.
#   Close it -> MySQL is asked to shut down properly, then Apache and the XAMPP Control Panel close.
#              Closing with the X, the Stop button, or Windows shutting down all do the same.
#   While open -> MySQL's own tables are checked (and repaired) at every start, and if MySQL
#              stops unexpectedly it is started again and checked. All of it is written to
#              storage\logs\launcher.log.
#
# First time only:  double-click make-desktop-shortcut.bat  (puts "Nestify" on the desktop).

param([switch]$Install)

$ErrorActionPreference = 'Continue'
$root  = Split-Path -Parent $MyInvocation.MyCommand.Path
$xampp = 'C:\xampp'
$url   = 'http://127.0.0.1:8000'

# ---------- First time: put a shortcut on the desktop ----------
if ($Install) {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut((Join-Path $desktop 'Nestify.lnk'))
    $link.TargetPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $link.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $root 'nestify.ps1') + '"'
    $link.WorkingDirectory = $root
    $link.IconLocation = (Join-Path $env:WINDIR 'System32\shell32.dll') + ',13'
    $link.Description = 'Start nestify; close the window to stop it safely'
    $link.Save()
    Write-Host ''
    Write-Host '  Done: "Nestify" is on your desktop.'
    Write-Host ''
    exit 0
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# Only one window at a time: a second click just opens the site.
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\NestifyLauncher', [ref]$created)
if (-not $created) { Start-Process $url; exit 0 }

# Database login from .env (used to ask MySQL to shut down).
$cfg = @{}
$envFile = Join-Path $root '.env'
if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) {
        if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*)$') { $cfg[$matches[1]] = $matches[2].Trim().Trim('"') }
    }
}

function Test-Running($name) { [bool](Get-Process -Name $name -ErrorAction SilentlyContinue) }

function Test-Port($port) {
    $c = New-Object System.Net.Sockets.TcpClient
    try { $c.Connect('127.0.0.1', $port); return $true } catch { return $false } finally { $c.Close() }
}

function Wait-Until($seconds, [scriptblock]$check) {
    for ($i = 0; $i -lt $seconds * 2; $i++) {
        if (& $check) { return $true }
        [System.Windows.Forms.Application]::DoEvents()
        Start-Sleep -Milliseconds 500
    }
    return [bool](& $check)
}

$logFile = Join-Path $root 'storage\logs\launcher.log'
function Write-Log($text) {
    try { Add-Content -Path $logFile -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $text) -Encoding UTF8 } catch {}
}

# Logins to try for MySQL's own tools: XAMPP's root, then the one in .env.
function Get-Logins {
    $l = @(, @('-u', 'root'))
    if ($cfg['DB_USERNAME']) { $l += , @('-u', $cfg['DB_USERNAME'], ('--password=' + $cfg['DB_PASSWORD'])) }
    return $l
}

function Start-MySql {
    Start-Process "$xampp\mysql\bin\mysqld.exe" -ArgumentList "--defaults-file=`"$xampp\mysql\bin\my.ini`"", '--standalone' `
        -WorkingDirectory $xampp -WindowStyle Hidden
}

# MySQL keeps its users and permissions in small tables that a crash can damage, and a damaged
# one makes MySQL crash again. Check them, repair what can be repaired, and say if any is left.
function Repair-MySqlTables {
    $check = "$xampp\mysql\bin\mysqlcheck.exe"
    foreach ($login in (Get-Logins)) {
        $out = & $check @login '--connect-timeout=5' '--auto-repair' 'mysql' 2>&1 | Out-String
        if ($LASTEXITCODE -eq 0 -or $out -match 'OK') {
            $after = & $check @login '--connect-timeout=5' '--silent' 'mysql' 2>&1 | Out-String
            $bad = ($after -split "`r?`n") | Where-Object { $_ -match '^\s*error' }
            if ($out -match 'Repairing') { Write-Log ("MySQL tables repaired:`r`n" + $out.Trim()) }
            if ($bad) { Write-Log ("MySQL tables still damaged:`r`n" + $after.Trim()); return $false }
            return $true
        }
    }
    Write-Log 'Could not check MySQL tables (no login worked).'
    return $true
}

function Start-Nestify {
    if (-not (Test-Running 'mysqld')) { Start-MySql }
    if (-not (Test-Running 'httpd')) {
        Start-Process "$xampp\apache\bin\httpd.exe" -WorkingDirectory $xampp -WindowStyle Hidden
    }
    $db  = Wait-Until 40 { Test-Port 3306 }
    $web = Wait-Until 20 { Test-Port 8000 }
    return @{ db = $db; web = $web }
}

function Stop-Nestify {
    $ok = $true
    if (Test-Running 'mysqld') {
        # A proper shutdown: MySQL finishes writing and closes its tables. (Never a forced kill.)
        $admin = "$xampp\mysql\bin\mysqladmin.exe"
        foreach ($login in (Get-Logins)) {
            & $admin @login '--connect-timeout=5' 'shutdown' 2>$null | Out-Null
            if ($LASTEXITCODE -eq 0) { break }
        }
        $ok = Wait-Until 60 { -not (Test-Running 'mysqld') }
    }
    # Apache holds no data, so it can simply be closed.
    Get-Process -Name 'httpd' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    if ($ok) {
        Get-Process -Name 'xampp-control' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    }
    return $ok
}

# ---------- The window ----------
$form = New-Object System.Windows.Forms.Form
$form.Text = 'Nestify'
$form.ClientSize = New-Object System.Drawing.Size(360, 150)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.Font = New-Object System.Drawing.Font('Segoe UI', 10)

$status = New-Object System.Windows.Forms.Label
$status.Location = New-Object System.Drawing.Point(16, 14)
$status.Size = New-Object System.Drawing.Size(330, 70)
$status.Text = 'Starting nestify...'
$form.Controls.Add($status)

$open = New-Object System.Windows.Forms.Button
$open.Text = 'Open site'
$open.Location = New-Object System.Drawing.Point(16, 98)
$open.Size = New-Object System.Drawing.Size(150, 36)
$open.Enabled = $false
$open.Add_Click({ Start-Process $url })
$form.Controls.Add($open)

$stop = New-Object System.Windows.Forms.Button
$stop.Text = 'Stop and close'
$stop.Location = New-Object System.Drawing.Point(194, 98)
$stop.Size = New-Object System.Drawing.Size(150, 36)
$stop.Add_Click({ $form.Close() })
$form.Controls.Add($stop)

$script:stopping = $false
$script:restarts = 0
$runningText = "nestify is running:  $url`r`nKeep this window open (you can minimise it).`r`nClose it to stop everything safely."
$damagedText = "`r`nWarning: some MySQL tables are damaged. Send storage\logs\launcher.log for help."

# Watch MySQL: if it stops by itself while nestify is open, start it again and check its tables.
$watch = New-Object System.Windows.Forms.Timer
$watch.Interval = 5000
$watch.Add_Tick({
    if ($script:stopping -or (Test-Running 'mysqld')) { return }
    $watch.Stop()
    $script:restarts++
    Write-Log "MySQL stopped unexpectedly; starting it again (restart $script:restarts)."
    $status.Text = 'MySQL stopped unexpectedly. Starting it again...'
    Start-MySql
    if (Wait-Until 40 { Test-Port 3306 }) {
        $healthy = Repair-MySqlTables
        $status.Text = $runningText + "`r`nMySQL was restarted after stopping by itself ($script:restarts)." + $(if ($healthy) { '' } else { $damagedText })
    } else {
        Write-Log 'MySQL did not start again.'
        $status.Text = "MySQL stopped and did not start again.`r`nOpen XAMPP Control Panel to see why."
    }
    if (-not $script:stopping) { $watch.Start() }
})

$form.Add_Shown({
    Write-Log 'Launcher opened.'
    $r = Start-Nestify
    if ($r.db -and $r.web) {
        $healthy = Repair-MySqlTables
        $status.Text = $runningText + $(if ($healthy) { '' } else { $damagedText })
        $open.Enabled = $true
        $watch.Start()
        Start-Process $url
    } else {
        $missing = @()
        if (-not $r.db)  { $missing += 'MySQL' }
        if (-not $r.web) { $missing += 'Apache' }
        $status.Text = ($missing -join ' and ') + " did not start.`r`nOpen XAMPP Control Panel to see why."
        $open.Enabled = $true
    }
})

$form.Add_FormClosing({
    $script:stopping = $true
    $watch.Stop()
    Write-Log 'Launcher closing; stopping MySQL and Apache.'
    $status.Text = 'Stopping safely... please wait.'
    $open.Enabled = $false; $stop.Enabled = $false
    $form.Refresh()
    if (-not (Stop-Nestify)) {
        [System.Windows.Forms.MessageBox]::Show(
            "MySQL did not stop by itself.`r`nOpen XAMPP Control Panel and press Stop next to MySQL before turning the computer off.",
            'Nestify') | Out-Null
        Start-Process "$xampp\xampp-control.exe"
    }
})

[void]$form.ShowDialog()
$mutex.ReleaseMutex()
