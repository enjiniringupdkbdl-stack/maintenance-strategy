// =====================================================================
// Membaca FMEA LANGSUNG dari spreadsheet Google (hanya baca / read-only)
// memakai service account. Spreadsheet FMEA cukup di-Share ke email
// service account sebagai Viewer. Tidak ada yang ditulis ke Google.
// =====================================================================
const crypto = require('crypto');

const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const SHEETS_URL = process.env.GOOGLE_SHEETS_URL || 'https://sheets.googleapis.com/v4/spreadsheets';
const TTL = +process.env.FMEA_CACHE_MS || 60000;                       // data FMEA disimpan sementara 60 detik
let akun = null, token = null, cache = null;

function bacaAkun() {
  if (akun !== null) return akun;
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return (akun = false);
  try {
    const j = JSON.parse(raw);
    if (!j.client_email || !j.private_key) throw new Error('kolom client_email/private_key tidak ada');
    akun = { email: j.client_email, key: j.private_key.replace(/\\n/g, '\n') };
  } catch (e) { throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON tidak valid (' + e.message + '). Tempel SELURUH isi file .json kunci service account.'); }
  return akun;
}
function aktif() { return !!bacaAkun(); }
const b64 = s => Buffer.from(s).toString('base64url');

async function ambilToken() {
  if (token && Date.now() < token.exp - 60000) return token.akses;
  const a = bacaAkun(), now = Math.floor(Date.now() / 1000);
  const isi = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' +
    b64(JSON.stringify({ iss: a.email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly', aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(isi).sign(a.key).toString('base64url');
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + isi + '.' + sig });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('Login service account ke Google gagal: ' + (j.error_description || j.error || r.status));
  token = { akses: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return token.akses;
}

function idDari(v) { v = String(v || '').trim(); const m = v.match(/\/d\/([a-zA-Z0-9_-]{20,})/); return m ? m[1] : v; }

/** → { fmea_master: [...], fmea_riwayat: [...] } dalam bentuk baris tabel yang sama dengan versi impor */
async function muatFmea(idSheet) {
  const id = idDari(process.env.FMEA_SPREADSHEET_ID || idSheet);
  if (!id) throw new Error('ID spreadsheet FMEA belum diisi (Environment Variable FMEA_SPREADSHEET_ID atau Config FMEA_SPREADSHEET_ID).');
  if (/script\.google\.com/.test(id)) throw new Error('FMEA_SPREADSHEET_ID berisi URL Web App. Isi dengan URL/ID SPREADSHEET FMEA (docs.google.com/spreadsheets/d/...).');
  if (cache && cache.id === id && Date.now() - cache.t < TTL) return cache.data;
  const tok = await ambilToken();
  const url = `${SHEETS_URL}/${id}/values:batchGet?ranges=${encodeURIComponent('Master_Asset!A2:E')}&ranges=${encodeURIComponent('Riwayat_FMEA!A2:ZZ')}&valueRenderOption=FORMATTED_VALUE`;
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + tok } });
  if (!r.ok) {
    const t = await r.text();
    if (r.status === 403 || r.status === 404) throw new Error(`Spreadsheet FMEA tidak bisa dibaca (HTTP ${r.status}). Pastikan spreadsheet di-Share ke ${bacaAkun().email} sebagai Viewer, Google Sheets API sudah di-Enable, dan ID-nya benar.`);
    throw new Error('Gagal membaca spreadsheet FMEA: HTTP ' + r.status + ' ' + t.slice(0, 200));
  }
  const j = await r.json(), vr = j.valueRanges || [];
  const master = ((vr[0] && vr[0].values) || []).filter(x => String(x[2] || '').trim()).map(x => ({
    unit: x[0] || '', system: x[1] || '', asset: String(x[2]).trim(), desc: x[3] || '', mpi: x[4] || '' }));
  // Riwayat: rev = jumlah baris per aset, isi = baris terakhir (JSON kolom B + lanjutan kolom D dst.)
  const akhir = {};
  ((vr[1] && vr[1].values) || []).forEach(x => {
    const a = String(x[0] || '').trim(); if (!a) return;
    let js = String(x[1] || ''); for (let c = 3; c < x.length; c++) if (x[c] !== '' && x[c] != null) js += String(x[c]);
    akhir[a] = { rev: ((akhir[a] && akhir[a].rev) || 0) + 1, last: x[2] || '', js };
  });
  const riwayat = Object.keys(akhir).map(a => ({ asset: a, rev: String(akhir[a].rev), last: akhir[a].last, json: akhir[a].js }));
  const data = { master, riwayat };
  cache = { id, t: Date.now(), data };
  return data;
}

module.exports = { aktif, muatFmea, emailAkun: () => (bacaAkun() || {}).email || '' };
