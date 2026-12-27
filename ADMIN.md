# What runs as administrator

Only two scripts need administrator rights: `install.ps1` and `uninstall.ps1`. The `.cmd` files and `update.ps1` only start them. Nothing else in this project changes the system.

To reproduce a setup on another PC: install Node.js for all users, put your `allowed-sites.txt` next to `install.ps1`, then run this in an administrator PowerShell window:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 -KidUser <account name>
```

To update an existing setup from a normal window, with the account signed out:

```powershell
powershell -ExecutionPolicy Bypass -File .\update.ps1 -KidUser <account name>
```

Start these from a normal PowerShell window or by double-clicking `install.cmd`. Started from inside some packaged apps (seen with the Claude desktop app's shell), Windows refuses to open the other account's settings: `reg load` fails with "The filename or extension is too long".

## Changes, in order

`<SID>` is the kiosk account's security ID: `(Get-LocalUser <account name>).SID.Value`

| # | Change | Check it (administrator window) |
|---|---|---|
| 1 | Creates a standard local account if the name is new, with the password you type | `Get-LocalUser <account name>` |
| 2 | Copies the program to `C:\Program Files\KidKiosk` | `dir "C:\Program Files\KidKiosk\app"` |
| 3 | Creates `C:\ProgramData\KidKiosk`. You can edit the list; the kiosk account can only read it | `icacls C:\ProgramData\KidKiosk` |
| 4 | Scheduled task `KidKioskProxy`: the website filter on `127.0.0.1:18888`, at startup, as LOCAL SERVICE | `Get-ScheduledTask KidKioskProxy` |
| 5 | Scheduled task `KidKioskPolicy`: applies list edits to Edge, at startup, as SYSTEM | `Get-ScheduledTask KidKioskPolicy` |
| 6 | Firewall rule `KidKiosk-<SID>`: blocks all outbound traffic for that account only | `Get-NetFirewallRule -Name "KidKiosk-*"` |
| 7 | In that account's registry: `Shell` (kiosk instead of desktop, two places) and `DisableTaskMgr` | see below |
| 8 | In that account's registry: Edge policies, including the block-all and allow lists | see below |
| 9 | Shortcut **Kid Kiosk allowed sites** on the installing user's desktop | |

Registry locations, below `HKEY_USERS\<SID>` (visible only while the account is signed in):

- `Software\Microsoft\Windows\CurrentVersion\Policies\System`: `Shell`, `DisableTaskMgr`
- `Software\Microsoft\Windows NT\CurrentVersion\Winlogon`: `Shell`
- `Software\Policies\Microsoft\Edge`: the values are listed in `FIXED` and `BLOCK` in `app/policy.js`

Your own account's settings and internet access are not changed.

## Undo

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1 -KidUser <account name>
```

This removes 2 and 4 to 8. It keeps the account, the `C:\ProgramData\KidKiosk` folder with your list and logs, and the shortcut.

## Log

Each run is recorded in `C:\ProgramData\KidKiosk\logs\install-<date>.txt`. Passwords are not recorded.
