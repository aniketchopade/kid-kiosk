'use strict';
// Turns allowed-sites.txt into Edge policies for the kiosk account only (its own registry hive).
// Runs as SYSTEM because the kiosk account must not be able to change them.
// usage: node policy.js <allowed-sites.txt> <registry root, e.g. HKEY_USERS\S-1-...> <work dir> [--once]
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const { watchRules, HOME_PORT } = require('./rules');
const REG = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
const HOME = `http://127.0.0.1:${HOME_PORT}/`;

const FIXED = {
  ProxySettings: JSON.stringify({ ProxyMode: 'fixed_servers', ProxyServer: '127.0.0.1:18888' }),
  HomepageLocation: HOME, NewTabPageLocation: HOME, HomepageIsNewTabPage: 0, ShowHomeButton: 1,
  BrowserSignin: 0, SyncDisabled: 1, BrowserAddProfileEnabled: 0, BrowserGuestModeEnabled: 0, InPrivateModeAvailability: 1,
  DeveloperToolsAvailability: 2, RemoteDebuggingAllowed: 0, HideFirstRunExperience: 1, AutoImportAtFirstRun: 4,
  DownloadRestrictions: 3, AllowFileSelectionDialogs: 0, PrintingEnabled: 0, PasswordManagerEnabled: 1,
  DefaultSearchProviderEnabled: 0, SearchSuggestEnabled: 0, HubsSidebarEnabled: 0, EdgeShoppingAssistantEnabled: 0,
  StartupBoostEnabled: 0, BackgroundModeEnabled: 0, DefaultNotificationsSetting: 2, DefaultGeolocationSetting: 2,
  AudioCaptureAllowed: 0, VideoCaptureAllowed: 0,
};
const BLOCK = ['*', 'file://*', 'javascript://*', 'edge://settings', 'edge://wallet', 'edge://password-manager', 'edge://flags', 'edge://extensions', 'edge://history',
  'edge://downloads', 'edge://favorites', 'edge://apps', 'edge://surf', 'edge://inspect', 'edge://net-internals'];

const q = s => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
function regFile(root, rules) {
  const key = `${root}\\Software\\Policies\\Microsoft\\Edge`;
  const list = (name, items) => `[-${key}\\${name}]\r\n[${key}\\${name}]\r\n` + items.slice(0, 1000).map((v, i) => `"${i + 1}"=${q(v)}\r\n`).join('');
  return 'Windows Registry Editor Version 5.00\r\n\r\n' + `[${key}]\r\n` +
    Object.entries(FIXED).map(([k, v]) => `"${k}"=${typeof v === 'number' ? 'dword:' + v.toString(16).padStart(8, '0') : q(v)}\r\n`).join('') +
    list('ExtensionInstallBlocklist', ['*']) + list('URLBlocklist', BLOCK) + list('URLAllowlist', rules.allowlist());
}
const reg = (...a) => spawnSync(REG, a, { encoding: 'utf8', windowsHide: true });
function apply(root, rules, work) {
  const f = path.join(work, 'policy.reg');
  fs.writeFileSync(f, '\uFEFF' + regFile(root, rules), 'utf16le');
  const r = reg('import', f);
  if (r.status) throw new Error('reg import failed: ' + r.stderr);
}
module.exports = { regFile, apply, reg };

if (require.main === module) {
  const [config, root, work, once] = process.argv.slice(2), rules = watchRules(config);
  if (once) apply(root, rules(), work);
  else {
    let done = null, loaded = false, tick = 0;
    setInterval(() => {
      try {
        // The hive exists only while the account is signed in; look for it every 4 seconds.
        if (tick++ % 2 === 0) { const now = reg('query', root).status === 0; if (now && !loaded) done = null; loaded = now; }
        const r = rules();
        if (loaded && r !== done) { apply(root, r, work); done = r; }
      } catch (e) { console.error(e.message); }
    }, 2000);
  }
}
