<#  Undoes install.ps1. Run from an administrator PowerShell window.
    uninstall.ps1 -KidUser <account name>
    Keeps the account itself and your allowed-sites.txt.  #>
param([Parameter(Mandatory)][string]$KidUser)
$ErrorActionPreference = 'Stop'
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Please run this from an administrator PowerShell window.' }
$sid = (Get-LocalUser -Name $KidUser).SID.Value
if (Test-Path "Registry::HKEY_USERS\$sid") { throw "'$KidUser' is still signed in. Sign it out (or restart the PC), then run this again." }
$hive = Join-Path (Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$sid").ProfileImagePath 'NTUSER.DAT'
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
if (-not (Invoke-Hive 'load', 'HKU\KidKioskSetup', $hive)) { throw 'Could not open the account settings. Restart the PC and try again.' }
try {
    $root = 'Registry::HKEY_USERS\KidKioskSetup\Software'
    Remove-ItemProperty "$root\Microsoft\Windows\CurrentVersion\Policies\System" -Name Shell, DisableTaskMgr -ErrorAction SilentlyContinue
    Remove-ItemProperty "$root\Microsoft\Windows NT\CurrentVersion\Winlogon" -Name Shell -ErrorAction SilentlyContinue
    Remove-Item "$root\Policies\Microsoft\Edge" -Recurse -Force -ErrorAction SilentlyContinue
}
finally { if (-not (Invoke-Hive 'unload', 'HKU\KidKioskSetup')) { Write-Warning 'Restart the PC before signing in to that account.' } }
Remove-NetFirewallRule -Name "KidKiosk-$sid" -ErrorAction SilentlyContinue
foreach ($t in 'KidKioskProxy', 'KidKioskPolicy') { if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $t; Unregister-ScheduledTask -TaskName $t -Confirm:$false } }
Remove-Item "$env:ProgramFiles\KidKiosk" -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "Removed. '$KidUser' is a normal account with normal internet again. Your list is still in $env:ProgramData\KidKiosk." -ForegroundColor Green
