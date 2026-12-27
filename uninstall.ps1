<#  Undoes install.ps1. Run from an administrator PowerShell window.
    uninstall.ps1 -KidUser <account name>
    Keeps the account itself and your allowed-sites.txt.  #>
param([Parameter(Mandatory)][string]$KidUser)
$ErrorActionPreference = 'Stop'
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Please run this from an administrator PowerShell window.' }
$sid = (Get-LocalUser -Name $KidUser).SID.Value
if (Test-Path "Registry::HKEY_USERS\$sid") { throw "'$KidUser' is still signed in. Sign it out (or restart the PC), then run this again." }
$hive = Join-Path (Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$sid").ProfileImagePath 'NTUSER.DAT'
reg load HKU\KidKioskSetup $hive | Out-Null; if ($LASTEXITCODE) { throw 'Could not open the account settings.' }
try {
    $root = 'Registry::HKEY_USERS\KidKioskSetup\Software'
    Remove-ItemProperty "$root\Microsoft\Windows\CurrentVersion\Policies\System" -Name Shell, DisableTaskMgr -ErrorAction SilentlyContinue
    Remove-ItemProperty "$root\Microsoft\Windows NT\CurrentVersion\Winlogon" -Name Shell -ErrorAction SilentlyContinue
    Remove-Item "$root\Policies\Microsoft\Edge" -Recurse -Force -ErrorAction SilentlyContinue
}
finally { for ($i = 0; $i -lt 10; $i++) { [GC]::Collect(); [GC]::WaitForPendingFinalizers(); reg unload HKU\KidKioskSetup 2>&1 | Out-Null; if (-not $LASTEXITCODE) { break }; Start-Sleep 1 } }
Remove-NetFirewallRule -Name "KidKiosk-$sid" -ErrorAction SilentlyContinue
foreach ($t in 'KidKioskProxy', 'KidKioskPolicy') { if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $t; Unregister-ScheduledTask -TaskName $t -Confirm:$false } }
Remove-Item "$env:ProgramFiles\KidKiosk" -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "Removed. '$KidUser' is a normal account with normal internet again. Your list is still in $env:ProgramData\KidKiosk." -ForegroundColor Green
