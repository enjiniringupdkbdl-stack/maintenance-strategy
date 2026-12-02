// Server uji lokal: meniru Supabase REST /rpc di atas PostgreSQL lokal + Google tiruan,
// dan menyajikan public/ + api/ seperti Vercel. Hanya untuk pengujian.
//   PGDB=e2e GOOGLE_PALSU=1 node tools/server-lokal.js
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const PORT = +process.env.PORT || 8787;
process.env.SUPABASE_URL = 'http://127.0.0.1:' + PORT + '/rest/v1';   // sengaja dengan /rest/v1: harus dinormalkan
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_uji';
let KUNCI_PUB = null, fmeaUbah = null;
if (process.env.GOOGLE_PALSU) {
  const { generateKeyPairSync } = require('crypto');
  const kp = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  KUNCI_PUB = kp.publicKey;
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ type: 'service_account', client_email: 'ms-baca@uji.iam.gserviceaccount.com', private_key: kp.privateKey });
  process.env.GOOGLE_TOKEN_URL = 'http://127.0.0.1:' + PORT + '/google/token';
  process.env.GOOGLE_SHEETS_URL = 'http://127.0.0.1:' + PORT + '/google/sheets';
  process.env.FMEA_SPREADSHEET_ID = 'SHEET_FMEA_UJI_1234567890abc';
}
const rpc = require('../api/rpc.js'), config = require('../api/config.js');
const PG = ['-h', '/tmp', '-p', '5433', '-U', 'postgres', '-d', process.env.PGDB || 'e2e', '-tA', '-v', 'ON_ERROR_STOP=1'];
function sql(q) { return execFileSync('psql', PG.concat(['-c', q]), { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); }
function body(req) { return new Promise(ok => { let s = ''; req.on('data', c => s += c); req.on('end', () => ok(s)); }); }
const tipe = {};
function argTipe(fn) {
  if (!tipe[fn]) {
    const r = sql(`select coalesce(array_to_json(proargnames)::text,'[]') || '|' || coalesce(array_to_json(string_to_array(nullif(oidvectortypes(proargtypes),''), ', '))::text,'[]') from pg_proc where proname = '${fn.replace(/[^a-z_]/g, '')}'`);
    if (!r) return null;
    const [n, t] = r.split('|'); tipe[fn] = { n: JSON.parse(n || '[]') || [], t: JSON.parse(t) };
  }
  return tipe[fn];
}
let nTmp = 0;
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/rpc') { req.body = JSON.parse(await body(req) || '{}'); return rpc(req, res); }
    if (u.pathname === '/api/config') return config(req, res);
    if (u.pathname === '/__fmea') { fmeaUbah = JSON.parse(await body(req)); return res.end('ok'); }
    if (u.pathname === '/google/token') {
      const b = new URLSearchParams(await body(req)), [h, c, sig] = b.get('assertion').split('.');
      const ok = require('crypto').createVerify('RSA-SHA256').update(h + '.' + c).verify(KUNCI_PUB, Buffer.from(sig, 'base64url'));
      if (!ok) { res.statusCode = 400; return res.end('{"error":"invalid_grant"}'); }
      return res.end(JSON.stringify({ access_token: 'gtok', expires_in: 3600 }));
    }
    if (u.pathname.startsWith('/google/sheets/')) {
      if (req.headers.authorization !== 'Bearer gtok') { res.statusCode = 401; return res.end('{}'); }
      const fm = fmeaUbah || require('./fmea_contoh.json');
      const riw = [];
      fm.riwayat.forEach(r => { const js = JSON.stringify(r[3]); riw.push([r[0], js.slice(0, 200), r[2], '', js.slice(200)]); });
      return res.end(JSON.stringify({ valueRanges: [{ values: fm.master }, { values: riw }] }));
    }
    const m = u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (m) {
      if (req.headers.apikey !== 'sb_secret_uji' || req.headers.authorization) { res.statusCode = 401; return res.end('{"message":"kunci salah"}'); }
      const a = argTipe(m[1]);
      if (!a) { res.statusCode = 404; return res.end('{"code":"PGRST202","message":"Could not find the function"}'); }
      const f = '/tmp/rpc_' + process.pid + '_' + (nTmp++) + '.json';
      fs.writeFileSync(f, await body(req) || '{}'); fs.chmodSync(f, 0o644);
      const j = `(select pg_read_file('${f}')::jsonb)`;
      const args = a.n.map((n, i) => {
        const t = a.t[i];
        if (t === 'jsonb') return `${n} => ${j}->'${n}'`;
        if (t === 'text[]') return `${n} => array(select jsonb_array_elements_text(${j}->'${n}'))`;
        return `${n} => (${j}->>'${n}')::${t}`;
      });
      try { const out = sql(`select to_jsonb(${m[1]}(${args.join(', ')}))`); res.setHeader('Content-Type', 'application/json'); res.end(out || 'null'); }
      catch (e) { const msg = String(e.stderr || e.message).replace(/^ERROR:\s*/m, '').split('\n')[0].replace(/^psql:.*?ERROR:\s*/, ''); res.statusCode = 400; res.end(JSON.stringify({ message: msg })); }
      fs.unlinkSync(f); return;
    }
    const p = path.join(__dirname, '..', 'public', u.pathname === '/' ? 'index.html' : u.pathname);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) { res.setHeader('Content-Type', /\.html$/.test(p) ? 'text/html; charset=utf-8' : /\.js$/.test(p) ? 'text/javascript' : 'application/octet-stream'); return res.end(fs.readFileSync(p)); }
    res.statusCode = 404; res.end('404');
  } catch (e) { res.statusCode = 500; res.end(String(e.stack || e)); }
}).listen(PORT, () => console.log('server lokal :' + PORT));
