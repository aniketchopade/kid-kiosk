'use strict';
// Allowlist proxy on 127.0.0.1. The firewall makes this the kiosk account's only way out.
// usage: node proxy.js <allowed-sites.txt> <blocked-log> <port>
const http = require('http'), net = require('net'), fs = require('fs'), dns = require('dns');
const { watchRules, toUrl } = require('./rules');

// Edge's own background chatter: still blocked, just kept out of the log.
const NOISE = /(^|\.)(microsoft\.com|bing\.com|msn\.com|live\.com|office\.com|skype\.com|kidkiosk\.example)$/;

function createProxy(config, log) {
  const rules = watchRules(config);
  let day = '', seen = new Set();
  function blocked(host) {
    const now = new Date(), today = now.toLocaleDateString('sv');
    if (today !== day) { day = today; seen = new Set(); }
    if (NOISE.test(host) || seen.size > 2000 || seen.has(host)) return; // each host once a day
    seen.add(host);
    try {
      if (fs.existsSync(log) && fs.statSync(log).size > 1e6) fs.unlinkSync(log);
      fs.appendFileSync(log, `${today} ${now.toTimeString().slice(0, 5)}  ${host}\r\n`);
    } catch { /* logging must never stop the proxy */ }
  }
  // Never let an allowed name point back at this computer.
  const lookup = (host, opt, cb) => dns.lookup(host, { ...opt, all: true }, (e, list) => {
    if (e) return cb(e);
    list = list.filter(a => !/^(127\.|0\.|::1$|::$|::ffff:127\.)/.test(a.address));
    if (!list.length) return cb(new Error('no public address'));
    opt.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
  const permitted = u => {
    const ok = !net.isIP(u.hostname.replace(/[[\]]/g, '')) && ['', '80', '443'].includes(u.port) && rules().network(u.hostname);
    if (!ok) blocked(u.hostname);
    return ok;
  };
  const server = http.createServer((req, res) => {
    const u = toUrl(req.url);
    if (!u || u.protocol !== 'http:') { res.writeHead(400).end(); return; }
    if (!permitted(u)) { res.writeHead(403).end(); return; }
    const headers = { ...req.headers, host: u.host };
    delete headers['proxy-connection']; delete headers.connection;
    const up = http.request({ host: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: req.method, headers, lookup, agent: false },
      r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); r.on('error', () => res.destroy()); });
    up.on('error', () => res.headersSent ? res.destroy() : res.writeHead(502).end());
    res.on('close', () => up.destroy());
    req.pipe(up);
  });
  server.on('connect', (req, client, head) => {
    client.on('error', () => {});
    const u = toUrl('http://' + req.url);
    if (!u || !permitted(u)) { client.end('HTTP/1.1 403 Blocked\r\nContent-Length: 0\r\n\r\n'); return; }
    const port = Number(/:(\d+)$/.exec(req.url)?.[1] || 443);
    const up = net.connect({ host: u.hostname, port, lookup, autoSelectFamily: true }, () => {
      client.write('HTTP/1.1 200 Connection established\r\n\r\n');
      if (head.length) up.write(head);
      up.pipe(client); client.pipe(up);
    });
    up.on('error', () => client.destroy());
    up.on('close', () => client.destroy());
    client.on('close', () => up.destroy());
  });
  server.on('clientError', (e, s) => s.destroy());
  return server;
}

module.exports = { createProxy };
if (require.main === module) {
  const [config, log, port] = process.argv.slice(2);
  createProxy(config, log).listen(Number(port), '127.0.0.1').on('error', e => { console.error(e.message); process.exit(1); });
}
