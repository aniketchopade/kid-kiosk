# Kid Kiosk

Turns a second Windows 11 account (Home edition is fine) into a locked-down browser that opens only the websites you allow. No Microsoft Family account, no assigned-access kiosk, no compiled programs.

## What the child gets

- Signing in opens Microsoft Edge instead of the Windows desktop. Closing it reopens it.
- A plain start page with Volume and Sign out. Addresses are typed in the address bar.
- Only sites in your list open. "Sign in with Google" and saved passwords can work; search, downloads, file uploads, extensions and developer tools are off.
- YouTube can play when embedded in an allowed page, while YouTube itself stays blocked.

## Install

Needs Windows 11, Microsoft Edge and [Node.js](https://nodejs.org) installed for all users (`C:\Program Files\nodejs`).

1. Download the zip from [Releases](../../releases). Right-click it, choose **Properties**, tick **Unblock**, then extract it.
2. Optional: copy `allowed-sites.example.txt` to `allowed-sites.txt` and edit it.
3. Double-click `install.cmd` and enter the name of the child's account. A new name creates a standard account. Your own account and administrators are refused.
4. Sign in as the child and check that an allowed site opens and another one is blocked.

Run it again at any time to repair or update. It keeps your live list. The child's account must be signed out.

Read the scripts before running them: they change firewall rules, scheduled tasks and another account's settings.

## Change the list

Use the **Kid Kiosk allowed sites** shortcut on your desktop (`C:\ProgramData\KidKiosk\allowed-sites.txt`). The file explains its own format. If the child is signed in, reload the start page and press the update button.

If a page looks broken, `C:\ProgramData\KidKiosk\logs\blocked.txt` shows the servers it was refused (each once a day).

## How it works

| Layer | What it does |
|---|---|
| Windows Firewall rule | Blocks all direct outbound traffic for the child's account only |
| `app/proxy.js` | Local filter, the account's only way out. Allows listed hosts. Runs as LOCAL SERVICE |
| `app/policy.js` | Writes the list into Edge's policies for that account, which decide what may open as a page. Runs as SYSTEM |
| `app/kiosk.js` | The account's shell. Keeps Edge open and refuses to browse if the firewall block or policies are missing |

## Limits

- Path rules (`site.com/path/`) are enforced by Edge when a page loads. Sites that switch pages without loading can get around them.
- `only-inside` limits YouTube to its embedded player, but the player works in every allowed page, not only the named one.
- This is a parental control, not protection against someone with administrator access or another boot disk. Give your own account a password.

## Administrator steps

[ADMIN.md](ADMIN.md) lists every change made with administrator rights, how to check it and how to undo it. Each run of the installer is logged in `C:\ProgramData\KidKiosk\logs\install-<date>.txt`.

## Uninstall

Sign the child out and double-click `uninstall.cmd`. The account and your list are kept.

## Tests

`node --test tests/rules.test.js`
