'use strict';
// Opens each named site through the filter and lists servers that were refused. usage: node sites.js <workdir> <port>
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { createProxy } = require('../app/proxy'), { Rules } = require('../app/rules');
const [work, port] = process.argv.slice(2), config = ['allowed-sites.txt', 'allowed-sites.example.txt'].map(f => path.join(__dirname, '..', f)).find(f => fs.existsSync(f));
fs.mkdirSync(work, { recursive: true });
const urls = [...new Rules(fs.readFileSync(config, 'utf8')).tiles.map(t => t.url), 'https://accounts.google.com/'];
Promise.all(urls.map((u, i) => new Promise(done => {
  const h = new URL(u).host, log = path.join(work, h + '.txt'); fs.rmSync(log, { force: true });
  createProxy(config, log).listen(+port + i, '127.0.0.1');
  spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', ['--headless=new', `--user-data-dir=${path.join(work, h)}`, `--proxy-server=http://127.0.0.1:${+port + i}`,
    '--no-first-run', '--window-size=1280,800', '--timeout=12000', `--screenshot=${path.join(work, h + '.png')}`, u], { stdio: 'ignore', timeout: 40000 }).on('exit', () => {
    console.log(u + '\n   refused: ' + (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\r\n').map(l => l.split('  ')[1]).filter(Boolean).join(' ') : '-')); done(); });
}))).then(() => process.exit());
