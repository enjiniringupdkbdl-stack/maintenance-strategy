// =====================================================================
// /api/rpc — server aplikasi Maintenance Strategy v2
// Browser mengirim {fn, args}. Perubahan data dijalankan oleh fungsi SQL
// di Supabase (atomik). Data FMEA dibaca langsung dari spreadsheet Google
// (hanya baca) atau dari salinan CSV di database.
// =====================================================================
const GOOGLE = require('../lib/google.js');
const L = require('../public/logika.js');

function asalUrl(v) { v = String(v || '').trim(); try { return new URL(v).origin; } catch (e) { return v.replace(/\/+$/, ''); } }
const URL_SB = asalUrl(process.env.SUPABASE_URL);
const KUNCI = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const ANON = (process.env.SUPABASE_ANON_KEY || '').trim();
const WAJIB_LOGIN = /^(ya|y|1|true)$/i.test(process.env.WAJIB_LOGIN || '');
const EMAIL_IZIN = (process.env.ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const tokenCache = new Map();

function hdr(extra) { return Object.assign({ apikey: KUNCI, 'Content-Type': 'application/json' }, /^eyJ/.test(KUNCI) ? { Authorization: 'Bearer ' + KUNCI } : {}, extra || {}); }

async function sql(fn, params) {
  let r;
  try { r = await fetch(`${URL_SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: hdr(), body: JSON.stringify(params || {}) }); }
  catch (e) { throw new Error('Database Supabase tidak bisa dihubungi. Bila proyek Supabase sedang dijeda (paused), buka dashboard Supabase lalu klik Restore project.'); }
  const t = await r.text();
  if (!r.ok) {
    let m = t; try { const j = JSON.parse(t); m = j.message || j.hint || t; } catch (e) {}
    if (/PGRST202|Could not find the function/.test(t)) m = 'Fungsi database belum dipasang. Jalankan supabase/schema.sql di Supabase SQL Editor.';
    if (/duplicate key/.test(m)) m = 'Data yang sama baru saja diubah pengguna lain. Muat ulang lalu coba lagi.';
    throw new Error(m);
  }
  return t ? JSON.parse(t) : null;
}

// ---------------- FMEA (hanya baca) ----------------
let fmeaCache = null;
async function fmea() {
  if (fmeaCache && Date.now() - fmeaCache.t < (+process.env.FMEA_CACHE_MS || 60000)) return fmeaCache.data;
  let mentah, sumber;
  if (GOOGLE.aktif()) { mentah = await GOOGLE.muatFmea(''); sumber = 'Google (langsung)'; }
  else { mentah = await sql('ms_fmea_db'); sumber = 'salinan CSV'; }
  const aset = {};
  (mentah.master || []).forEach(m => {
    const a = String(m.asset || '').trim().toUpperCase(); if (!a) return;
    aset[a] = { asset: a, unit: String(m.unit || ''), system: String(m.system || ''), desc: L.bersih(m.desc), rev: '', last: '', items: [], p: L.aset(a) };
  });
  (mentah.riwayat || []).forEach(r => {
    const a = String(r.asset || '').trim().toUpperCase(); if (!a) return;
    let it = []; try { it = JSON.parse(r.json || '[]'); } catch (e) { it = []; }
    if (!Array.isArray(it)) it = [];
    const x = aset[a] || (aset[a] = { asset: a, unit: '', system: '', desc: '', items: [], p: L.aset(a) });
    x.rev = String(r.rev || ''); x.last = String(r.last || '');
    x.items = it.map(i => {
      const fdt = L.bersih(i.failure_defense_task || i.task_name || ''), fm = L.bersih(i.failure_mode || '');
      return { fm, fdt, type: L.bersih(i.fdt_type || '').toUpperCase(), freq: L.bersih(i.frequency || ''), pic: L.bersih(i.pic || ''),
               mh: i.man_hour == null ? '' : L.bersih(i.man_hour), ji: String(i.job_instruction || ''), pmt: L.bersih(i.pmt || ''), fp: L.fp(a, fm, fdt) };
    }).filter(i => i.fdt);
  });
  const data = { aset, sumber, t: Date.now() };
  fmeaCache = { t: Date.now(), data };
  return data;
}
function ringkasAset(x) { return { asset: x.asset, desc: x.desc, unit: x.unit, system: x.system, rev: x.rev, last: x.last, items: x.items }; }

/** Bandingkan potret dasar FMEA dengan FMEA terkini */
function cekDasar(dasar, f) {
  const peta = {};
  Object.values(f.aset).forEach(x => x.items.forEach(i => { peta[i.fp] = Object.assign({ asset: x.asset, rev: x.rev }, i); }));
  return dasar.map(d => {
    if (d.sumber !== 'FMEA') return Object.assign(d, { cek: 'NONFMEA' });
    const k = peta[d.fp];
    if (!k) return Object.assign(d, { cek: 'HILANG', beda: ['FDT tidak ditemukan di FMEA (dihapus atau namanya diubah)'] });
    const beda = [];
    if (L.bersih(k.freq) !== L.bersih(d.frequency)) beda.push('frequency');
    if (L.bersih(k.mh) !== L.bersih(d.man_hour)) beda.push('man hour');
    if (L.bersih(k.ji) !== L.bersih(d.job_instruction)) beda.push('job instruction');
    if (k.type !== L.bersih(d.fdt_type).toUpperCase()) beda.push('tipe FDT');
    if (L.bersih(k.pic) !== L.bersih(d.pic)) beda.push('PIC');
    return Object.assign(d, { cek: beda.length ? 'BERUBAH' : 'OK', beda, kini: beda.length ? k : undefined });
  });
}

// ---------------- daftar fungsi ----------------
const FN = {
  async data() {
    const d = await sql('ms_data');
    let f = null, galat = '';
    try { f = await fmea(); } catch (e) { galat = e.message; }
    d.dasar = f ? cekDasar(d.dasar, f) : d.dasar.map(x => Object.assign(x, { cek: x.sumber === 'FMEA' ? 'TIDAK_TERBACA' : 'NONFMEA' }));
    // ringkasan FDT PM/PDM untuk dashboard
    let fdt = { total: 0, berjp: 0, perUnit: {} };
    if (f) {
      const tertaut = {};
      const aktif = {}; d.jp.forEach(j => { if (j.status === 'ACTIVE' || j.status === 'DRAFT') aktif[j.jpnum] = 1; });
      d.dasar.forEach(x => { if (x.sumber === 'FMEA' && aktif[x.jpnum]) tertaut[x.fp] = 1; });
      Object.values(f.aset).forEach(x => x.items.forEach(i => {
        if (['PM', 'PDM'].indexOf(i.type) < 0) return;
        const u = x.p ? x.p.site + '-' + x.p.jenis : '?';
        const pu = fdt.perUnit[u] || (fdt.perUnit[u] = { total: 0, berjp: 0 });
        fdt.total++; pu.total++;
        if (tertaut[i.fp]) { fdt.berjp++; pu.berjp++; }
      }));
    }
    d.fmea = { ok: !!f, galat, sumber: f ? f.sumber : '', nAset: f ? Object.keys(f.aset).length : 0, fdt };
    return d;
  },
  /** aset FMEA satu unit (site+jenis) dan sistem (KKS 3 huruf) */
  async fmea_aset(args) {
    const f = await fmea(), site = String(args.site || '').toUpperCase(), jenis = String(args.jenis || '').toUpperCase(), sistem = String(args.sistem || '').toUpperCase();
    return Object.values(f.aset).filter(x => x.p && x.p.site === site && x.p.jenis === jenis && (!sistem || x.p.kks3 === sistem))
      .sort((a, b) => a.asset < b.asset ? -1 : 1).map(ringkasAset);
  },
  /** daftar sistem (KKS 3 huruf) yang punya FMEA di satu unit */
  async fmea_sistem(args) {
    const f = await fmea(), site = String(args.site || '').toUpperCase(), jenis = String(args.jenis || '').toUpperCase(), s = {};
    Object.values(f.aset).forEach(x => {
      if (!x.p || x.p.site !== site || x.p.jenis !== jenis) return;
      const k = x.p.kks3, o = s[k] || (s[k] = { sistem: k, aset: 0, fdt: 0, contoh: x.desc || x.asset });
      o.aset++; o.fdt += x.items.filter(i => ['PM', 'PDM'].indexOf(i.type) >= 0).length;
    });
    return Object.values(s).sort((a, b) => a.sistem < b.sistem ? -1 : 1);
  },
  async fmea_cari(args) {
    const f = await fmea(), q = String(args.q || '').toUpperCase().trim().split(/\s+/).filter(String);
    if (!q.length) return [];
    return Object.values(f.aset).filter(x => q.every(w => (x.asset + ' ' + x.desc.toUpperCase()).indexOf(w) >= 0)).slice(0, 40).map(ringkasAset);
  },
  jp_baru: (a, o) => sql('ms_jp_baru', { p: a.p, p_oleh: o }),
  edit: (a, o) => sql('ms_edit', { p_jpnum: a.jpnum, p_oleh: o }),
  simpan: (a, o) => sql('ms_simpan', { p_id: a.id, p: a.p, p_oleh: o }),
  aktifkan: (a, o) => sql('ms_aktifkan', { p_id: a.id, p_oleh: o }),
  hapus_draft: (a, o) => sql('ms_hapus_draft', { p_id: a.id, p_oleh: o }),
  nonaktif: (a, o) => sql('ms_nonaktif', { p_jpnum: a.jpnum, p_oleh: o }),
  aktif_lagi: (a, o) => sql('ms_aktif_lagi', { p_jpnum: a.jpnum, p_oleh: o }),
  dasar_simpan: (a, o) => sql('ms_dasar_simpan', { p_jpnum: a.jpnum, p_list: a.list, p_oleh: o }),
  dasar_cek: (a, o) => sql('ms_dasar_cek', { p_list: a.list, p_oleh: o }),
  pending: () => sql('ms_pending'),
  ekspor: (a, o) => sql('ms_ekspor', { p_oleh: o }),
  batch: a => sql('ms_batch', { p_id: a.id }),
  impor: (a, o) => sql('ms_impor', { p_rows: a.rows, p_reset: !!a.reset, p_oleh: o }),
  impor_ref: (a, o) => sql('ms_impor_ref', { p_rows: a.rows, p_jenis: a.jenis, p_oleh: o }),
  async impor_fmea(a, o) {
    if (GOOGLE.aktif()) throw new Error('FMEA sudah dibaca langsung dari Google; impor CSV tidak diperlukan.');
    const r = await sql('ms_impor_fmea', { p_master: a.master || null, p_riwayat: a.riwayat || null, p_oleh: o });
    fmeaCache = null; return r;
  }
};

async function siapaPengguna(token) {
  if (!token) return null;
  const c = tokenCache.get(token);
  if (c && Date.now() - c.t < 60000) return c.email;
  const r = await fetch(`${URL_SB}/auth/v1/user`, { headers: { apikey: ANON || KUNCI, Authorization: 'Bearer ' + token } });
  if (!r.ok) return null;
  const email = String((await r.json()).email || '').toLowerCase();
  if (email) tokenCache.set(token, { t: Date.now(), email });
  return email || null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const kirim = (o, kode) => { res.statusCode = kode || 200; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  if (req.method !== 'POST') return kirim({ error: 'POST saja' }, 405);
  try {
    if (!URL_SB || !KUNCI) throw new Error('Server belum dikonfigurasi: isi SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Vercel → Settings → Environment Variables, lalu Redeploy.');
    let body = req.body;
    if (!body || typeof body !== 'object') body = JSON.parse(await new Promise(ok => { let s = ''; req.on('data', c => s += c); req.on('end', () => ok(s || '{}')); }));
    let oleh;
    if (WAJIB_LOGIN) {
      oleh = await siapaPengguna(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
      if (!oleh) return kirim({ error: 'Sesi login habis. Silakan login ulang.', login: true }, 401);
      if (EMAIL_IZIN.length && EMAIL_IZIN.indexOf(oleh) < 0) return kirim({ error: 'Akun ' + oleh + ' tidak diizinkan.' }, 403);
    } else {
      let n = ''; try { n = decodeURIComponent(String(req.headers['x-nama'] || '')); } catch (e) {}
      oleh = n.replace(/[^\w .@-]/g, '').trim().slice(0, 60) || 'tanpa-nama';
    }
    const f = FN[String(body.fn || '')];
    if (!f) return kirim({ error: 'Fungsi tidak dikenal: ' + body.fn }, 400);
    const hasil = await f(body.args || {}, oleh);
    if (/^(jp_baru|edit|simpan|aktifkan|hapus_draft|nonaktif|aktif_lagi|dasar_simpan|dasar_cek|ekspor|impor)/.test(body.fn)) { /* data berubah */ }
    kirim({ hasil });
  } catch (e) {
    kirim({ error: String(e && e.message || e) });
  }
};
