<#  Reinstalls the kiosk from a normal PowerShell window: asks for administrator permission,
    runs install.ps1, then checks that the installed files match this folder.
    update.ps1 -KidUser <account name>     (that account must be signed out)  #>
param([Parameter(Mandatory)][string]$KidUser)
if ($KidUser -match '["''`$;&|]') { throw 'That account name has characters this script cannot pass on. Use install.cmd instead.' }
try {
    $p = Start-Process powershell -Verb RunAs -PassThru -Wait -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\install.ps1`" -KidUser `"$KidUser`""
} catch { throw "Not started: $($_.Exception.Message)" }
Get-ChildItem "$env:ProgramData\KidKiosk\logs\install-*.txt" | Sort-Object Name | Select-Object -Last 1 | Get-Content
if ($p.ExitCode) { throw "install.ps1 failed (code $($p.ExitCode))." }
foreach ($f in Get-ChildItem "$PSScriptRoot\app\*.js") {
    $same = (Get-FileHash $f.FullName).Hash -eq (Get-FileHash "$env:ProgramFiles\KidKiosk\app\$($f.Name)").Hash
    "$($f.Name) installed correctly: $same"
}
