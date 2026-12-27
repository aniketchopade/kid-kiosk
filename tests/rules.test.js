'use strict';
const test = require('node:test'), { equal, ok, deepEqual } = require('node:assert'), fs = require('fs'), path = require('path');
const { Rules } = require('../app/rules'), { homeServer, readAllowlist, same } = require('../app/kiosk'), { regFile, apply, reg } = require('../app/policy');
const r = new Rules(`school.org | School
www.creator.com/Teacher
www.creator.com/posts/
www.google.com/recaptcha/
accounts.google.com
youtube.com only-inside school.org
~googlevideo.com
~cdn.helper.net   # styles
`), a = r.allowlist();
test('list', () => {
  equal(r.tiles.length, 1);
  for (const x of ['school.org', '.www.creator.com/posts/', '.www.google.com/recaptcha/', 'accounts.google.com', 'youtube.com/embed/']) ok(a.includes(x), x);
  for (const x of ['youtube.com', 'google.com', 'www.google.com', 'creator.com', 'www.creator.com', 'cdn.helper.net', '*']) ok(!a.includes(x), x);
});
test('network', () => {
  for (const h of ['login.school.org', 'accounts.google.com', 'www.creator.com', 'rr1.googlevideo.com', 'cdn.helper.net']) ok(r.network(h), h);
  for (const h of ['mail.google.com', 'google.com', 'evilschool.org', 'school.org.evil.com', 'helper.net', 'creator.com']) ok(!r.network(h), h);
});
test('example list is usable', () => {
  const e = new Rules(fs.readFileSync(path.join(__dirname, '../allowed-sites.example.txt'), 'utf8'));
  equal(e.pages.length, 3); ok(e.network('www.nasa.gov')); ok(!e.network('accounts.google.com')); ok(!e.allowlist().includes('www.google.com'));
});
test('junk stays blocked', () => {
  deepEqual(new Rules('com\n*\n[sites]\n#x.com\nfoo bar\nhttp://\n10.0.0.1\na.org/"x').pages, []);
  equal(new Rules('https://www.a.org/').pages[0].host, 'a.org');
  equal(new Rules().network('school.org'), false);
});
test('policy file blocks everything first', () => ok(regFile('X', r).includes('URLBlocklist]\r\n"1"="*"')));
test('home page', async () => {
  let n = 0; const s = homeServer({ actions: { volume: () => n++ } }); await new Promise(f => s.listen(0, '127.0.0.1', f));
  const o = `http://127.0.0.1:${s.address().port}`, post = origin => fetch(o + '/volume', { method: 'POST', redirect: 'manual', headers: { origin } }).then(x => x.status);
  ok((await (await fetch(o)).text()).includes('Type a website address'));
  equal(await post('https://evil.com'), 403); equal(n, 0); equal(await post(o), 303); equal(n, 1); s.close(); s.closeAllConnections();
});
test('Notepad line endings', () => {
  const t = 'a.org | A  # note\r\n~b.net   # helper\r\n# c.org\r\n', n = x => { const { pages, helpers, tiles } = new Rules(x); return { pages, helpers, tiles }; };
  deepEqual(n(t), n(t.replace(/\r/g, ''))); equal(n(t).helpers[0], 'b.net'); equal(n(t).tiles[0].name, 'A');
});
test('original Ubuntu syntax', () => {
  const u = new Rules('https://www.school.org/\r\nyoutube.com only-inside school.org\r\nwww.google.com/recaptcha/\r\n~vjs.zencdn.net   # css\r\n');
  deepEqual(u.allowlist().slice(3), ['school.org', '.www.google.com/recaptcha/', 'youtube.com/embed/']); ok(u.network('vjs.zencdn.net'));
});
test('kiosk reads back exactly what policy.js wrote, and notices changes', () => {
  const root = 'HKEY_CURRENT_USER\\Software\\KidKioskTest';
  try { apply(root, r, require('os').tmpdir()); ok(same(readAllowlist(root), a)); ok(!same(readAllowlist(root), [...a, 'new.org'])); }
  finally { reg('delete', root, '/f'); }
});
test('update button only when the list changed', async () => {
  for (const old of [true, false]) {
    const s = homeServer({ outdated: () => old }); await new Promise(f => s.listen(0, '127.0.0.1', f));
    equal((await (await fetch(`http://127.0.0.1:${s.address().port}`)).text()).includes('/update'), old); s.close(); s.closeAllConnections();
  }
});
