'use strict';
// Reads allowed-sites.txt. Anything not understood is ignored, which means blocked.
const fs = require('fs');

const HOME_PORT = 18889;
const HOST = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/; // two labels or more, never a bare "com"
const norm = h => (h || '').toLowerCase().replace(/\.$/, '');
const under = (h, d) => h === d || h.endsWith('.' + d);
const isYouTube = h => under(h, 'youtube.com') || under(h, 'youtube-nocookie.com');
const toUrl = s => { try { return new URL(s); } catch { return null; } };

class Rules {
  constructor(text = '') {
    this.pages = []; this.helpers = []; this.embeds = []; this.tiles = [];
    for (const raw of text.replace(/\uFEFF/g, '').split(/\r\n|\r|\n/)) {
      let line = raw.replace(/(^|\s)#.*$/, '').trim();
      if (!line) continue;
      const bar = line.indexOf('|'), name = bar < 0 ? '' : line.slice(bar + 1).trim();
      if (bar >= 0) line = line.slice(0, bar).trim();
      const inside = /^(\S+)\s+only-inside\s+\S+$/i.exec(line);
      if (inside) line = inside[1];
      const helper = line[0] === '~';
      const m = /^(https?:\/\/)?([^/?#:\s]+)(\/\S*)?$/i.exec(helper ? line.slice(1) : line);
      if (!m) continue;
      let host = norm(m[2]).replace(/^\*\./, '');
      const path = (m[3] || '').replace(/[?#].*$/, '');
      const whole = path === '' || path === '/';
      if (m[1] && whole) host = host.replace(/^www\./, '');
      if (!HOST.test(host) || !/^[\w\-./~%]*$/.test(path)) continue;
      if (helper) this.helpers.push(host);
      else if (inside) (isYouTube(host) ? this.embeds : this.helpers).push(host);
      else {
        this.pages.push({ host, path: whole ? '' : path });
        if (name) this.tiles.push({ name, host, url: `https://${host}${whole ? '/' : path}` });
      }
    }
  }
  /** Proxy: may this server be contacted at all? */
  network(h) {
    h = norm(h);
    return this.pages.some(p => p.path ? h === p.host : under(h, p.host)) || [...this.helpers, ...this.embeds].some(d => under(h, d));
  }
  /** Edge URLAllowlist entries: what may open as a page or frame. */
  allowlist() {
    const list = [`127.0.0.1:${HOME_PORT}`, 'blob:*', 'data:*'];
    for (const p of this.pages) list.push(p.path ? `.${p.host}${p.path}` : p.host);
    for (const h of this.embeds) list.push(`${h}/embed/`);
    return [...new Set(list)];
  }
}

/** Returns a function giving the current rules; re-reads on change. Missing file = nothing allowed. */
function watchRules(file) {
  let rules = new Rules(), stamp = '';
  return () => {
    try {
      const s = fs.statSync(file), now = s.mtimeMs + ':' + s.size;
      if (now !== stamp) { rules = new Rules(fs.readFileSync(file, 'utf8')); stamp = now; }
    } catch (e) { if (e.code === 'ENOENT') { rules = new Rules(); stamp = ''; } } // otherwise mid-save: keep last good
    return rules;
  };
}

module.exports = { Rules, watchRules, toUrl, HOME_PORT };
