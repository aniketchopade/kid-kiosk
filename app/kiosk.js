'use strict';
// The kiosk account's whole desktop: keeps Edge open and serves the plain start page.
// Edge itself is NOT controlled from here (Google refuses sign-in in controlled browsers); its policies do the blocking.
const { spawn, spawnSync } = require('child_process');
const http = require('http'), net = require('net'), path = require('path');
const { watchRules, HOME_PORT } = require('./rules');
const EDGE = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe');
const SYS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');

const CSS = `body{font:20px 'Segoe UI',sans-serif;margin:48px;background:#f4f7fa;color:#16324a}h1{font-size:36px}
form{margin-top:40px}button{font:600 18px 'Segoe UI',sans-serif;color:#fff;background:#1c3d5a;border:0;border-radius:8px;padding:12px 26px;margin-right:12px;cursor:pointer}`;
const page = body => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Start</title><style>${CSS}</style>${body}`;

function homeServer({ locked = () => false, outdated = () => false, actions = {} } = {}) {
  return http.createServer((req, res) => {
    const origin = `http://127.0.0.1:${req.socket.localPort}`;
    if (req.headers.host !== origin.slice(7)) { res.writeHead(403).end(); return; }
    if (req.method === 'POST') { // buttons; other websites cannot press them
      const act = req.headers.origin === origin && actions[req.url.slice(1)];
      if (act) act();
      res.writeHead(act ? 303 : 403, { Location: '/' }).end(); return;
    }
    if (req.url !== '/') { res.writeHead(404).end(); return; }
    const update = outdated() ? '<button formaction="/update">Use the updated site list (reopens the browser)</button>' : '';
    const buttons = '<form method="post">' + update + '<button formaction="/volume">Volume</button><button formaction="/signout">Sign out</button></form>';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(page(locked()
      ? '<h1>Browsing is locked</h1><p>Internet protection is off for this account. Ask a parent to run install.ps1 again.</p>' + buttons
      : '<h1>Type a website address in the bar at the top</h1><p>For example: nasa.gov</p>' + buttons));
  });
}
/** Page/frame entries currently in this account's Edge policy. */
function readAllowlist(root = 'HKCU') {
  const r = spawnSync(path.join(SYS, 'reg.exe'), ['query', root + '\\Software\\Policies\\Microsoft\\Edge\\URLAllowlist'], { encoding: 'utf8' });
  return r.status ? [] : [...r.stdout.matchAll(/^\s+\d+\s+REG_SZ\s+(.*?)\s*$/gm)].map(m => m[1]);
}
const same = (a, b) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');
module.exports = { homeServer, readAllowlist, same };

/** True only if this account cannot reach the internet directly and Edge's block-everything policy is present. */
async function protectedNow() {
  const direct = await new Promise(res => {
    const c = net.connect({ host: '1.1.1.1', port: 443, timeout: 3000 }), end = v => { c.destroy(); res(v); };
    c.on('connect', () => end(true)); c.on('error', () => end(false)); c.on('timeout', () => end(false));
  });
  const r = spawnSync(path.join(SYS, 'reg.exe'), ['query', 'HKCU\\Software\\Policies\\Microsoft\\Edge\\URLBlocklist', '/v', '1'], { encoding: 'utf8' });
  return !direct && r.status === 0 && /REG_SZ\s+\*\s*$/m.test(r.stdout);
}

if (require.main === module) {
  const rules = watchRules(path.join(process.env.ProgramData || 'C:\\ProgramData', 'KidKiosk', 'allowed-sites.txt'));
  const run = (exe, args = []) => spawn(path.join(SYS, exe), args, { stdio: 'ignore' }).on('error', () => {});
  let ok = false, using = [], edge = null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Edge reads its policy at start-up and then only every 15 minutes or so, so a changed list needs a reopened Edge.
  const outdated = () => ok && !same(rules().allowlist(), using);
  const update = () => { // ask Edge to close normally; the loop below reopens it
    if (!edge) return;
    const e = edge; run('taskkill.exe', ['/PID', String(e.pid)]);
    setTimeout(() => { if (e.exitCode === null) run('taskkill.exe', ['/F', '/T', '/PID', String(e.pid)]); }, 5000);
  };
  process.title = 'Kid Kiosk';
  console.log('Kid Kiosk is running. Please leave this window open.');
  homeServer({ locked: () => !ok, outdated, actions: { update, volume: () => run('sndvol.exe'), signout: () => run('shutdown.exe', ['/l']) } }).listen(HOME_PORT, '127.0.0.1');
  (async function loop() {
    ok = await protectedNow();
    for (let i = 0; ok && i < 20 && !same(rules().allowlist(), using = readAllowlist()); i++) await sleep(1000); // wait for policy.js
    const home = `http://127.0.0.1:${HOME_PORT}/`;
    const args = [`--user-data-dir=${path.join(process.env.LOCALAPPDATA, 'KidKiosk', ok ? 'edge' : 'locked')}`, '--no-first-run', '--no-default-browser-check',
      ...(ok ? ['--proxy-server=http://127.0.0.1:18888', '--start-maximized', home] : ['--kiosk', home, '--edge-kiosk-type=fullscreen'])];
    edge = spawn(EDGE, args, { stdio: 'ignore' }).on('exit', () => setTimeout(loop, 1500)).on('error', () => setTimeout(loop, 5000)); // closed: reopen
  })();
}
