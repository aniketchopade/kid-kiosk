<#  Sets up the kiosk account. Run from an administrator PowerShell window.
    install.ps1 -KidUser <account name>
    Safe to run again: it repairs the setup and keeps your allowed-sites.txt.  #>
param([Parameter(Mandatory)][string]$KidUser)
$ErrorActionPreference = 'Stop'
$app = "$env:ProgramFiles\KidKiosk"; $data = "$env:ProgramData\KidKiosk"; $config = "$data\allowed-sites.txt"
$node = "$env:ProgramFiles\nodejs\node.exe"; $port = 18888
function Step($t) { Write-Host "`n> $t" -ForegroundColor Cyan }
function Native { $exe, $rest = $args; & $exe @rest | Out-Null; if ($LASTEXITCODE) { throw "$exe failed (code $LASTEXITCODE): $rest" } }

function Invoke-Hive([string[]]$RegArgs) { # reg.exe with retries: the file can be briefly locked by Windows or antivirus
    $ErrorActionPreference = 'Continue'
    for ($i = 1; $i -le 15; $i++) {
        [GC]::Collect(); [GC]::WaitForPendingFinalizers()
        $out = (& reg.exe @RegArgs 2>&1 | Out-String).Trim()
        if (-not $LASTEXITCODE) { return $true }
        if ($i -eq 1) { Write-Host "  waiting (reg $($RegArgs[0])): $out" }
        Start-Sleep 2
    }
    return $false
}

Step 'Checking'
$me = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not ([Security.Principal.WindowsPrincipal]$me).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Please run this from an administrator PowerShell window.' }
New-Item -ItemType Directory -Force "$data\logs" | Out-Null
Start-Transcript "$data\logs\install-$(Get-Date -Format yyyyMMdd-HHmmss).txt" | Out-Null # record of every admin run
trap { Write-Host "`nSTOPPED: $_" -ForegroundColor Red; try { Stop-Transcript | Out-Null } catch { }; exit 1 }
foreach ($f in $node, "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe") {
    if (-not (Test-Path $f) -or (Get-AuthenticodeSignature $f).Status -ne 'Valid') { throw "Missing or unsigned: $f" }
}
if (Get-NetFirewallProfile | Where-Object { "$($_.Enabled)" -ne 'True' }) { throw 'Windows Firewall is off for at least one network type. Turn it on first.' }

$user = Get-LocalUser -Name $KidUser -ErrorAction SilentlyContinue
$cred = $null
if (-not $user) {
    if ((Read-Host "Account '$KidUser' does not exist. Create it as a standard user? (y/n)") -ne 'y') { throw 'Cancelled, nothing was changed.' }
    $pw = Read-Host 'Choose a password for it (cannot be empty)' -AsSecureString
    if ($pw.Length -eq 0) { throw 'A password is required.' }
    $user = New-LocalUser -Name $KidUser -Password $pw -PasswordNeverExpires -UserMayNotChangePassword -Description 'Kid Kiosk'
    Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $user
    $cred = New-Object Management.Automation.PSCredential("$env:COMPUTERNAME\$KidUser", $pw)
}
$sid = $user.SID.Value
if ($sid -eq $me.User.Value) { throw 'That is your own account. Choose the other one.' }
if (Get-LocalGroupMember -SID 'S-1-5-32-544' | Where-Object { $_.SID.Value -eq $sid }) { throw "'$KidUser' is an administrator and could undo everything. Make it a standard user first." }
if (-not $user.Enabled) { throw "'$KidUser' is turned off in Windows. Turn it on first, or choose another name." }

$profileKey = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$sid"
if (-not (Test-Path $profileKey)) {
    if (-not $cred) { throw "'$KidUser' has never signed in. Sign in to it once, sign out, then run this again." }
    Start-Process "$env:SystemRoot\System32\whoami.exe" -Credential $cred -LoadUserProfile -WorkingDirectory "$env:SystemRoot\System32" -WindowStyle Hidden -Wait
}
for ($i = 0; (Test-Path "Registry::HKEY_USERS\$sid") -and $i -lt 20; $i++) { Start-Sleep 1 }
if (Test-Path "Registry::HKEY_USERS\$sid") { throw "'$KidUser' is still signed in. Sign it out (or restart the PC), then run this again." }
$hive = Join-Path (Get-ItemProperty $profileKey).ProfileImagePath 'NTUSER.DAT'

Step 'Copying files'
Get-ScheduledTask -TaskName KidKioskProxy, KidKioskPolicy -ErrorAction SilentlyContinue | Stop-ScheduledTask
New-Item -ItemType Directory -Force "$app\app", "$app\work", "$data\logs" | Out-Null
Copy-Item "$PSScriptRoot\app\*.js" "$app\app" -Force
if (-not (Test-Path $config)) { # your own list if there is one, otherwise the examples
    $list = "$PSScriptRoot\allowed-sites.txt", "$PSScriptRoot\allowed-sites.example.txt" | Where-Object { Test-Path $_ } | Select-Object -First 1
    Copy-Item $list $config
}
# Only you and administrators can change the list. The kiosk account can only read it.
Native icacls $data /setowner '*S-1-5-32-544' /T /Q
Native icacls $data /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "*$($me.User.Value):(OI)(CI)M" '*S-1-5-32-545:(OI)(CI)RX' '*S-1-5-19:(OI)(CI)RX' /Q
Native icacls $config /reset /Q
Native icacls "$data\logs" /grant '*S-1-5-19:(OI)(CI)M' /Q

Step 'Starting the website filter'
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$app\app\proxy.js`" `"$config`" `"$data\logs\blocked.txt`" $port"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName KidKioskProxy -Action $action -Trigger (New-ScheduledTaskTrigger -AtStartup) -Settings $settings `
    -Principal (New-ScheduledTaskPrincipal -UserId 'NT AUTHORITY\LOCAL SERVICE' -LogonType ServiceAccount) -Force | Out-Null
Start-ScheduledTask -TaskName KidKioskProxy
# Applies edits of the list to the kiosk account's Edge while it is signed in.
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$app\app\policy.js`" `"$config`" HKEY_USERS\$sid `"$app\work`""
Register-ScheduledTask -TaskName KidKioskPolicy -Action $action -Trigger (New-ScheduledTaskTrigger -AtStartup) -Settings $settings `
    -Principal (New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount) -Force | Out-Null
Start-ScheduledTask -TaskName KidKioskPolicy

Step "Blocking direct internet for '$KidUser'"
$rule = "KidKiosk-$sid"
Remove-NetFirewallRule -Name $rule -ErrorAction SilentlyContinue
New-NetFirewallRule -Name $rule -DisplayName "Kid Kiosk: block internet for $KidUser" -Direction Outbound -Action Block -Profile Any -LocalUser "D:(A;;CC;;;$sid)" | Out-Null

Step 'Replacing its Windows desktop with the kiosk'
$tmp = 'KidKioskSetup'
if (-not (Invoke-Hive 'load', "HKU\$tmp", $hive)) { throw "Could not open the settings of '$KidUser'. Run this from a normal PowerShell window or install.cmd, not from inside another app. If that is what you did, restart the PC and try again before that account signs in." }
try {
    $root = "Registry::HKEY_USERS\$tmp\Software"
    function SetValue($key, $name, $value) {
        if (-not (Test-Path "$root\$key")) { New-Item "$root\$key" -Force | Out-Null }
        Set-ItemProperty "$root\$key" -Name $name -Value $value -Type $(if ($value -is [int]) { 'DWord' } else { 'String' })
    }
    $shell = "`"$node`" `"$app\app\kiosk.js`""
    SetValue 'Microsoft\Windows\CurrentVersion\Policies\System' 'Shell' $shell
    SetValue 'Microsoft\Windows NT\CurrentVersion\Winlogon' 'Shell' $shell
    SetValue 'Microsoft\Windows\CurrentVersion\Policies\System' 'DisableTaskMgr' 1
    Native $node "$app\app\policy.js" $config "HKEY_USERS\$tmp" "$app\work" --once
}
finally {
    if (-not (Invoke-Hive 'unload', "HKU\$tmp")) { Write-Warning 'Could not release the account settings file. Restart the PC before signing in to the kiosk account.' }
}

Step 'Adding a desktop shortcut to the list'
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Kid Kiosk allowed sites.lnk'))
$lnk.TargetPath = "$env:SystemRoot\System32\notepad.exe"; $lnk.Arguments = "`"$config`""; $lnk.Save()

Step 'Testing the filter'
function Probe($h) { "$(curl.exe -s -o NUL -w '%{http_connect}' -x "http://127.0.0.1:$port" --max-time 10 "https://$h/")" }
for ($i = 0; $i -lt 10 -and (Probe 'example.com') -ne '403'; $i++) { Start-Sleep 1 }
$site = (Select-String -Path $config -Pattern '^\s*([a-z0-9.-]+\.[a-z]+)' | Select-Object -First 1).Matches[0].Groups[1].Value
$blocked = Probe 'example.com'; $allowed = Probe $site
Write-Host "  example.com: $blocked (want 403)   ${site}: $allowed (want 200)"
if ($blocked -ne '403' -or $allowed -ne '200') { Write-Warning 'The filter is not answering as expected. The kiosk account stays offline until it does.' }
else { Write-Host "`nDone. Sign out and sign in as '$KidUser' to try it. Ctrl+Alt+Del always lets you sign out." -ForegroundColor Green }
Stop-Transcript | Out-Null
