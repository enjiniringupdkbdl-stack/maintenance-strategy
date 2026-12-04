// =====================================================================
// Maintenance Strategy v2 — halaman
// =====================================================================
var L = window.LOGIKA;
var $ = function (id) { return document.getElementById(id); };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function angka(v) { if (v === null || v === undefined || v === '') return ''; var n = Number(v); return isNaN(n) ? String(v) : String(Math.round(n * 100) / 100); }
function tgl(s) { if (!s) return ''; var d = new Date(s); return isNaN(d) ? s : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }); }
function toast(m, salah) { var t = $('toast'); t.innerText = m; t.className = salah ? 'e' : ''; clearTimeout(toast.h); toast.h = setTimeout(function () { t.className = 'hidden'; }, salah ? 7000 : 3000); }
function sibuk(on) { $('muat').classList.toggle('hidden', !on); }

// ---------------- koneksi server ----------------
var CFG = null, SESI = null, NAMA = '';
function auth(path, body, token) {
  return fetch(CFG.url + '/auth/v1/' + path, { method: 'POST', headers: Object.assign({ apikey: CFG.anon, 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body || {}) })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error_description || j.msg || j.message || ('HTTP ' + r.status)); return j; }); });
}
function simpanSesi(j) { SESI = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000, email: (j.user && j.user.email) || (SESI && SESI.email) || '' }; try { localStorage.setItem('ms2_sesi', JSON.stringify(SESI)); } catch (e) {} }
function tokenAktif() {
  if (!CFG.login) return Promise.resolve(null);
  if (!SESI) return Promise.reject(new Error('Belum login'));
  if (Date.now() < SESI.expires_at - 60000) return Promise.resolve(SESI.access_token);
  return auth('token?grant_type=refresh_token', { refresh_token: SESI.refresh_token }).then(function (j) { simpanSesi(j); return SESI.access_token; })
    .catch(function (e) { SESI = null; tampilLogin('Sesi habis, silakan login ulang.'); throw e; });
}
function panggil(fn, args, diam) {
  if (!diam) sibuk(true);
  return tokenAktif().then(function (tok) {
    var h = { 'Content-Type': 'application/json' };
    if (tok) h.Authorization = 'Bearer ' + tok; else h['X-Nama'] = encodeURIComponent(NAMA);
    return fetch('/api/rpc', { method: 'POST', headers: h, body: JSON.stringify({ fn: fn, args: args || {} }) });
  }).then(function (r) { return r.json().catch(function () { throw new Error('Server tidak merespons dengan benar (HTTP ' + r.status + ').'); }); })
    .then(function (j) {
      sibuk(false);
      if (j.login) { SESI = null; tampilLogin(j.error); }
      if (j.error) throw new Error(j.error);
      return j.hasil;
    }, function (e) { sibuk(false); throw e; });
}
function gagal(e) { toast(e.message || String(e), true); }
function tampilLogin(p) { $('loginBox').classList.remove('hidden'); $('lgPesan').classList.toggle('hidden', !p); $('lgPesan').innerText = p || ''; }
function masuk() {
  auth('token?grant_type=password', { email: $('lgEmail').value.trim(), password: $('lgPass').value }).then(function (j) {
    simpanSesi(j); $('loginBox').classList.add('hidden'); $('userNama').innerText = SESI.email; muat();
  }).catch(function (e) { tampilLogin(/invalid/i.test(e.message) ? 'Email atau password salah.' : e.message); });
}
function keluar() { SESI = null; try { localStorage.removeItem('ms2_sesi'); } catch (e) {} location.reload(); }
function gantiNama() {
  var n = (prompt('Nama Anda (untuk catatan aktivitas):', NAMA) || '').trim(); if (!n) return;
  NAMA = n; try { localStorage.setItem('ms_nama', n); } catch (e) {} $('userNama').innerText = n;
}

// ---------------- data ----------------
var DB = null, G = {}, GL = [], REF = {}, ADMIN = /[?&]admin=1/.test(location.search);
var F = { q: '', status: 'AD', dasar: '', district: '', hal: 0 };
var TAB = 'dash', PANEL = null, WZ = null, PENDING = null;
var URUT_STATUS = { DRAFT: 0, ACTIVE: 1, INACTIVE: 1, REVISED: 2 };

function muat() {
  return panggil('data').then(function (d) { DB = d; olah(); tampil(); }).catch(gagal);
}
function olah() {
  REF = { UNIT: [], BIDANG: {}, INTERVAL: {}, TEMPLATE: {}, PERSONGROUP: [], CRAFT: [] };
  DB.ref.forEach(function (x) {
    if (x.jenis === 'UNIT') REF.UNIT.push({ site: x.kode, jenis: x.kode2, district: x.nilai1, nama: x.deskripsi });
    else if (x.jenis === 'BIDANG') REF.BIDANG[x.kode + '|' + x.kode2] = { owner: x.nilai1, craft: x.nilai2, pic: x.nilai3, label: x.deskripsi };
    else if (x.jenis === 'INTERVAL') REF.INTERVAL[x.kode] = Number(x.nilai1);
    else if (x.jenis === 'TEMPLATE') REF.TEMPLATE[x.kode] = x.deskripsi;
    else if (x.jenis === 'PERSONGROUP') REF.PERSONGROUP.push(x.kode);
    else if (x.jenis === 'CRAFT') REF.CRAFT.push({ craft: x.kode, skill: x.kode2 });
  });
  if (!Object.keys(REF.INTERVAL).length) REF.INTERVAL = L.INTERVAL;
  G = {};
  DB.jp.forEach(function (r) {
    var g = G[r.jpnum] || (G[r.jpnum] = { jpnum: r.jpnum, revs: [], dasar: [], p: L.jp(r.jpnum) });
    g.revs.push(r);
    if (r.status === 'DRAFT') g.draft = r; else if (r.status === 'ACTIVE' || r.status === 'INACTIVE') g.aktif = r;
  });
  DB.dasar.forEach(function (d) { if (G[d.jpnum]) G[d.jpnum].dasar.push(d); });
  GL = Object.keys(G).sort().map(function (k) {
    var g = G[k];
    g.revs.sort(function (a, b) { return (URUT_STATUS[a.status] - URUT_STATUS[b.status]) || (b.rev - a.rev); });
    g.dst = g.dasar.some(function (d) { return d.cek === 'BERUBAH' || d.cek === 'HILANG'; }) ? 'CEK'
      : g.dasar.some(function (d) { return d.sumber === 'FMEA'; }) ? 'FMEA' : g.dasar.length ? 'NONFMEA' : 'TANPA';
    g.pending = !!(g.aktif && g.aktif.perlu_ekspor);
    g.baru = !g.aktif && g.draft && g.draft.basis_rev == null;
    return g;
  });
}
function basisDari(g, r) { if (r.status !== 'DRAFT') return null; return g.revs.filter(function (x) { return x.rev === r.basis_rev && x.status !== 'DRAFT'; })[0] || null; }
function task1(r) { return (r && r.tasks && r.tasks[0]) || {}; }
function labor1(r) { var t = task1(r); return (t.labors && t.labors[0]) || {}; }

// ---------------- kerangka tab ----------------
var TABS = [['dash', '📊 Dashboard'], ['jp', '📋 Job Plan'], ['task', '🧩 JP Task'], ['labor', '👷 JP Labor'], ['ekspor', '📤 Ekspor Loader'], ['ref', '📚 Referensi']];
if (ADMIN) TABS.push(['impor', '🛠 Impor Data']);
function pindah(t) { TAB = t; PANEL = PANEL && t !== 'dash' ? PANEL : null; tampil(); window.scrollTo(0, 0); }
function simpanGulir() {
  var o = { win: window.scrollY, el: {} };
  ['gulirTabel', 'daftarFdt'].forEach(function (id) { var e = $(id); if (e) o.el[id] = e.scrollTop; });
  return o;
}
function pulihGulir(o) {
  Object.keys(o.el).forEach(function (id) { var e = $(id); if (e) e.scrollTop = o.el[id]; });
  window.scrollTo(0, o.win);
}
function tampil() {
  var gulir = simpanGulir();
  tampilIsi();
  pulihGulir(gulir);
}
function tampilIsi() {
  $('tabs').innerHTML = TABS.map(function (t) { return '<button class="' + (TAB === t[0] ? 'on' : '') + '" onclick="pindah(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('');
  var f = DB && DB.fmea;
  $('fmeaInfo').innerHTML = f && !f.ok ? '<div class="err mb"><b>Data FMEA tidak terbaca</b> — ' + esc(f.galat || '') + ' Tautan FDT dan JP baru belum bisa dipakai. Periksa GOOGLE_SERVICE_ACCOUNT_JSON / FMEA_SPREADSHEET_ID di Vercel, atau impor CSV FMEA lewat ?admin=1.</div>' : '';
  if (!DB) return;
  ({ dash: tDash, jp: tJp, task: tJp, labor: tJp, ekspor: tEkspor, ref: tRef, impor: tImpor })[TAB]();
}

// =====================================================================
// DASHBOARD
// =====================================================================
function hitung() {
  var k = { total: 0, inaktif: 0, fmea: 0, non: 0, tanpa: 0, cek: 0, draft: 0, pending: 0, baru: 0 }, dist = {};
  GL.forEach(function (g) {
    if (g.draft) k.draft++;
    if (g.pending) k.pending++;
    if (!g.aktif) { if (g.baru) k.baru++; return; }
    if (g.aktif.status === 'INACTIVE') { k.inaktif++; return; }
    k.total++;
    if (g.dst === 'CEK') k.cek++;
    if (g.dst === 'FMEA' || g.dst === 'CEK') k.fmea++; else if (g.dst === 'NONFMEA') k.non++; else k.tanpa++;
    var d = g.aktif.district || '-', x = dist[d] || (dist[d] = { d: d, total: 0, fmea: 0, non: 0, tanpa: 0, cek: 0, draft: 0 });
    x.total++; if (g.dst === 'FMEA' || g.dst === 'CEK') x.fmea++; else if (g.dst === 'NONFMEA') x.non++; else x.tanpa++;
    if (g.dst === 'CEK') x.cek++; if (g.draft) x.draft++;
  });
  return { k: k, dist: Object.keys(dist).sort().map(function (d) { return dist[d]; }) };
}
function keDistrict(d) { keJp('AD', ''); F.district = d; tampil(); }
function keJp(status, dasar) { F.status = status; F.dasar = dasar; F.q = ''; F.district = ''; F.hal = 0; pindah('jp'); }
function tDash() {
  var h = hitung(), k = h.k, f = DB.fmea.fdt || { total: 0, berjp: 0, perUnit: {} };
  function kpi(cls, t, n, s, aksi) { return '<div class="kpi ' + cls + '" onclick="' + aksi + '"><div class="t">' + t + '</div><div class="n">' + n + '</div><div class="s">' + s + '</div></div>'; }
  var pct = function (a, b) { return b ? Math.round(a / b * 100) : 0; };
  var unit = Object.keys(f.perUnit).sort().map(function (u) { var x = f.perUnit[u]; return '<tr><td>' + esc(u) + '</td><td>' + x.total + '</td><td>' + x.berjp + '</td><td>' + (x.total - x.berjp) + '</td><td style="width:180px"><div class="bar"><div style="width:' + pct(x.berjp, x.total) + '%"></div></div> ' + pct(x.berjp, x.total) + '%</td></tr>'; }).join('');
  $('isi').innerHTML =
    '<div class="card"><div class="row mb"><h2 class="grow">Ringkasan Job Plan</h2><button class="btn b7" onclick="unduhDash()">⬇ Unduh Excel</button></div><div class="kpis">' +
    kpi('', 'Total JP aktif', k.total, 'JP berstatus ACTIVE', "keJp('ACTIVE','')") +
    kpi('g', 'Tertaut FMEA', k.fmea, pct(k.fmea, k.total) + '% dari JP aktif', "keJp('AD','FMEA')") +
    kpi('pu', 'Dasar non-FMEA', k.non, 'OEM / regulasi / lainnya', "keJp('AD','NONFMEA')") +
    kpi('r', 'Tanpa dasar', k.tanpa, 'perlu ditautkan ke FMEA', "keJp('ACTIVE','TANPA')") +
    kpi('o', 'Perlu dicek', k.cek, 'FMEA berubah sejak ditautkan', "keJp('AD','CEK')") +
    kpi('y', 'DRAFT', k.draft, k.baru + ' JP baru, ' + (k.draft - k.baru) + ' revisi', "keJp('DRAFT','')") +
    kpi('bl', 'Menunggu ekspor', k.pending, 'belum masuk loader', "pindah('ekspor')") +
    kpi('gr', 'INACTIVE', k.inaktif, 'JP tidak dipakai', "keJp('INACTIVE','')") +
    '</div></div>' +
    '<div class="g2"><div class="card"><h2>Cakupan FDT PM/PDM di FMEA</h2><p class="sub mb">' + (DB.fmea.ok ? 'Sumber: ' + esc(DB.fmea.sumber) + ' · ' + DB.fmea.nAset + ' aset' : 'FMEA tidak terbaca') + '</p>' +
    '<div class="kpis mb"><div class="kpi gr"><div class="t">FDT PM/PDM</div><div class="n">' + f.total + '</div></div><div class="kpi g"><div class="t">Sudah ber-JP</div><div class="n">' + f.berjp + '</div><div class="s">' + pct(f.berjp, f.total) + '%</div></div><div class="kpi r"><div class="t">Belum ber-JP</div><div class="n">' + (f.total - f.berjp) + '</div></div></div>' +
    '<table class="t"><tr><th>Unit</th><th>FDT</th><th>Ber-JP</th><th>Belum</th><th>Cakupan</th></tr>' + (unit || '<tr><td colspan="5" class="kecil">Belum ada data.</td></tr>') + '</table></div>' +
    '<div class="card"><h2>Per district</h2><table class="t mt"><tr><th>District</th><th>JP aktif</th><th>Tertaut FMEA</th><th>Non-FMEA</th><th>Tanpa dasar</th><th>Perlu dicek</th><th>DRAFT</th></tr>' +
    h.dist.map(function (x) { return '<tr><td><a href="#" onclick="keDistrict(\'' + esc(x.d) + '\');return false;">' + esc(x.d) + '</a></td><td>' + x.total + '</td><td>' + x.fmea + '</td><td>' + x.non + '</td><td>' + x.tanpa + '</td><td>' + x.cek + '</td><td>' + x.draft + '</td></tr>'; }).join('') + '</table></div></div>' +
    '<div class="card"><h2>Aktivitas terakhir</h2><div class="scroll" style="max-height:320px"><table class="t"><tr><th>Waktu</th><th>Oleh</th><th>Aksi</th><th>JP</th><th>Keterangan</th></tr>' +
    DB.log.slice(0, 80).map(function (l) { return '<tr><td>' + tgl(l.waktu) + '</td><td>' + esc(l.oleh) + '</td><td>' + esc(l.aksi) + '</td><td class="mono">' + esc(l.jpnum) + '</td><td>' + esc(l.ket) + '</td></tr>'; }).join('') + '</table></div></div>';
}
function unduhDash() {
  var h = hitung(), k = h.k, f = DB.fmea.fdt || { perUnit: {} };
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Indikator', 'Jumlah'], ['JP aktif', k.total], ['Tertaut FMEA', k.fmea], ['Dasar non-FMEA', k.non], ['Tanpa dasar', k.tanpa], ['Perlu dicek', k.cek], ['DRAFT', k.draft], ['Menunggu ekspor', k.pending], ['INACTIVE', k.inaktif], ['FDT PM/PDM di FMEA', f.total || 0], ['FDT sudah ber-JP', f.berjp || 0]]), 'Ringkasan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['District', 'JP aktif', 'Tertaut FMEA', 'Non-FMEA', 'Tanpa dasar', 'Perlu dicek', 'DRAFT']].concat(h.dist.map(function (x) { return [x.d, x.total, x.fmea, x.non, x.tanpa, x.cek, x.draft]; }))), 'Per District');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Unit', 'FDT PM/PDM', 'Ber-JP', 'Belum']].concat(Object.keys(f.perUnit).sort().map(function (u) { var x = f.perUnit[u]; return [u, x.total, x.berjp, x.total - x.berjp]; }))), 'Cakupan FDT');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['JPNUM', 'STATUS', 'REV', 'DESCRIPTION', 'DASAR', 'ASET / ALASAN', 'FDT']].concat(GL.filter(function (g) { return g.aktif; }).map(function (g) {
    return [g.jpnum, g.aktif.status, g.aktif.rev, g.aktif.description, ({ CEK: 'Perlu dicek', FMEA: 'FMEA', NONFMEA: 'Non-FMEA', TANPA: 'Tanpa dasar' })[g.dst],
      g.dasar.map(function (d) { return d.sumber === 'FMEA' ? d.assetnum : d.sumber + ': ' + d.alasan; }).join('; '), uniq(g.dasar.map(function (d) { return d.fdt; })).join('; ')];
  }))), 'Dasar JP');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Waktu', 'Oleh', 'Aksi', 'JP', 'Keterangan']].concat(DB.log.map(function (l) { return [tgl(l.waktu), l.oleh, l.aksi, l.jpnum, l.ket]; }))), 'Aktivitas');
  XLSX.writeFile(wb, 'Dashboard_MS_' + stamp() + '.xlsx');
}
var FMEA_URL_BAWAAN = 'https://script.google.com/macros/s/AKfycbxy82bhqFfxPdb3R3PzJ1TowTZTxWRY631-vHDIpXM1mzRq67ZOLVvW7mOO2S02c_JT/exec';
function linkFmea(asset, isi) {
  var url = (CFG && CFG.fmeaUrl) || FMEA_URL_BAWAAN;
  if (!asset) return isi;
  return '<a href="' + esc(url + '?asset=' + encodeURIComponent(asset)) + '" target="_blank" rel="noopener" title="Buka Form Worksheet FMEA aset ini di aplikasi FMEA" style="color:inherit">' + isi + ' ↗</a>';
}
function uniq(a) { var o = []; a.forEach(function (x) { if (x && o.indexOf(x) < 0) o.push(x); }); return o; }
function stamp() { var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); }

// =====================================================================
// JOB PLAN / JP TASK / JP LABOR (satu tabel, kolom berbeda)
// =====================================================================
var PER_HAL = 60;
function lolosStatus(r) {
  var s = F.status;
  if (s === 'ALL') return true;
  if (s === 'AD') return r.status === 'ACTIVE' || r.status === 'DRAFT';
  if (s === 'PENDING') return r.perlu_ekspor || r.status === 'DRAFT';
  return r.status === s;
}
function grupTersaring() {
  var q = F.q.trim().toUpperCase().split(/\s+/).filter(String);
  return GL.filter(function (g) {
    if (F.dasar && g.dst !== F.dasar) return false;
    if (F.status === 'PENDING' && !g.pending && !g.draft) return false;
    var a = g.aktif || g.draft || g.revs[0];
    if (F.district && a.district !== F.district) return false;
    if (q.length) { var teks = (g.jpnum + ' ' + g.revs.map(function (r) { return r.description + ' ' + task1(r).task_desc; }).join(' ') + ' ' + g.dasar.map(function (d) { return d.assetnum + ' ' + d.fdt; }).join(' ')).toUpperCase(); if (!q.every(function (w) { return teks.indexOf(w) >= 0; })) return false; }
    return g.revs.some(lolosStatus) || (PANEL && PANEL.jpnum === g.jpnum);
  });
}
function opsi(daftar, nilai, kosong) {
  var a = daftar.slice(); if (nilai && a.indexOf(nilai) < 0) a.unshift(nilai);
  return (kosong ? '<option value="">' + kosong + '</option>' : '') + a.map(function (x) { var v = Array.isArray(x) ? x[0] : x, t = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(v) + '"' + (v === nilai ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
}
function filterBar() {
  var dist = uniq(GL.map(function (g) { return (g.aktif || g.draft || g.revs[0]).district; })).sort();
  return '<div class="row mb">' +
    '<input id="fq" class="grow" style="max-width:340px" placeholder="🔍 Cari JPNUM / deskripsi / aset / FDT…" value="' + esc(F.q) + '" oninput="F.q=this.value;F.hal=0;clearTimeout(window._fq);window._fq=setTimeout(function(){tampil();var e=$(\'fq\');e.focus();e.setSelectionRange(e.value.length,e.value.length);},250)">' +
    '<select style="width:auto" onchange="F.status=this.value;F.hal=0;tampil()">' + opsi([['AD', 'Status: ACTIVE + DRAFT'], ['ALL', 'Status: semua (dengan riwayat)'], ['ACTIVE', 'ACTIVE'], ['DRAFT', 'DRAFT'], ['REVISED', 'REVISED'], ['INACTIVE', 'INACTIVE'], ['PENDING', 'Menunggu ekspor + DRAFT']], F.status) + '</select>' +
    '<select style="width:auto" onchange="F.dasar=this.value;F.hal=0;tampil()">' + opsi([['', 'Dasar: semua'], ['TANPA', 'Tanpa dasar'], ['FMEA', 'Tertaut FMEA'], ['NONFMEA', 'Dasar non-FMEA'], ['CEK', '⚠ Perlu dicek']], F.dasar) + '</select>' +
    '<select style="width:auto" onchange="F.district=this.value;F.hal=0;tampil()">' + opsi(dist, F.district, 'District: semua') + '</select>' +
    '<span class="grow"></span>' +
    (TAB === 'jp' ? '<button class="btn b2" onclick="wzBuka()">＋ JP Baru</button>' : '') +
    '<button class="btn b7" onclick="unduhTab()">⬇ Unduh Excel</button></div>';
}
var KOLOM = {
  jp: ['JPNUM', 'ORGID', 'DISTRICT', 'SITEID', 'PLUSCREVNUM', 'STATUS', 'DESCRIPTION', 'PERSONGROUP', 'JPDURATION'],
  task: ['JPNUM', 'ORGID', 'SITEID', 'PLUSCREVNUM', 'JOBTASK.\nJPTASK', 'JOBTASK.\nPLUSCJPREVNUM', 'JOBTASK.\nTASKDURATION', 'JOBTASK.\nDESCRIPTION', 'JOBTASK.\nOWNERGROUP', 'JOBTASK.\nLONGDESCRIPTION'],
  labor: ['JPNUM', 'ORGID', 'SITEID', 'PLUSCREVNUM', 'JOBLABOR.\nJPTASK', 'JOBLABOR.\nCRAFT', 'JOBLABOR.\nLABORHRS', 'JOBLABOR.\nSKILLLEVEL', 'JOBLABOR.\nQUANTITY']
};
function tJp() {
  var gs = grupTersaring(), nHal = Math.max(1, Math.ceil(gs.length / PER_HAL));
  if (F.hal >= nHal) F.hal = nHal - 1;
  var potong = gs.slice(F.hal * PER_HAL, (F.hal + 1) * PER_HAL);
  var judul = { jp: 'Job Plan', task: 'JP Task', labor: 'JP Labor' }[TAB];
  var kolom = KOLOM[TAB], ncol = kolom.length + 2;
  var badan = potong.map(function (g) { return barisGrup(g, ncol); }).join('');
  $('isi').innerHTML = '<div class="card">' +
    '<div class="row mb"><h2 class="grow">' + judul + '</h2><span class="kecil">Edit hanya di baris DRAFT (kuning). Kolom abu-abu terkunci. Biru = berubah dari rev sebelumnya. JPDURATION = TASKDURATION = LABORHRS.</span></div>' +
    (WZ && TAB === 'jp' ? wzHtml() : '') + filterBar() +
    '<div class="scroll" id="gulirTabel"><table class="t"><thead><tr><th>Aksi</th><th>Dasar</th>' + kolom.map(function (k) { return '<th>' + esc(k) + '</th>'; }).join('') + '</tr></thead><tbody>' +
    (badan || '<tr><td colspan="' + ncol + '" class="kecil" style="padding:16px">Tidak ada JP yang cocok dengan filter.</td></tr>') + '</tbody></table></div>' +
    '<div class="hal"><span class="kecil">' + gs.length + ' JP · halaman ' + (F.hal + 1) + '/' + nHal + '</span>' +
    '<button class="btn b4 sm" ' + (F.hal ? '' : 'disabled') + ' onclick="F.hal--;tampil()">‹ Sebelumnya</button><button class="btn b4 sm" ' + (F.hal < nHal - 1 ? '' : 'disabled') + ' onclick="F.hal++;tampil()">Berikutnya ›</button></div></div>';
}
function badgeDasar(g) {
  var n = g.dasar.filter(function (d) { return d.sumber === 'FMEA'; }).length;
  var b = { CEK: '<span class="badge o">⚠ Perlu dicek</span>', FMEA: '<span class="badge g">FMEA · ' + n + ' aset</span>', NONFMEA: '<span class="badge pu">' + esc((g.dasar[0] || {}).sumber || 'Non-FMEA') + '</span>', TANPA: '<span class="badge r">Tanpa dasar</span>' }[g.dst];
  return '<a href="#" onclick="bukaPanel(\'' + esc(g.jpnum) + '\');return false;" title="Lihat / ubah dasar JP">' + b + '</a>';
}
function aksiBaris(g, r) {
  var j = esc(g.jpnum), h = '';
  if (r.status === 'DRAFT') h = '<button class="btn b2 sm" onclick="aktifkan(\'' + r.id + '\')" title="Jadikan ACTIVE">✅ Jadikan ACTIVE</button> <button class="btn b3 sm" onclick="hapusDraft(\'' + r.id + '\')" title="Hapus DRAFT">🗑</button>' +
    (r.basis_rev != null ? ' <button class="btn b4 sm" onclick="nonaktifDariDraft(\'' + r.id + '\')" title="JP tidak dipakai lagi: buang DRAFT ini dan ubah status JP menjadi INACTIVE">⛔ INACTIVE</button>' : '');
  else if (r.status === 'ACTIVE') h = g.draft ? '<span class="kecil">ada DRAFT ↑</span>' : '<button class="btn b1 sm" onclick="edit(\'' + j + '\')">✏ Edit</button>';
  else if (r.status === 'INACTIVE') h = '<button class="btn b4 sm" onclick="aktifLagi(\'' + j + '\')">↩ Aktifkan lagi</button>';
  else h = '<span class="kecil">riwayat</span>';
  return h;
}
function sel(r, key, nilai, lama, isi) {
  var ubah = lama !== null && lama !== undefined && String(nilai == null ? '' : nilai) !== String(lama == null ? '' : lama);
  return '<td class="' + (ubah ? 'ubah' : '') + '"' + (ubah ? ' title="Sebelumnya: ' + esc(lama) + '"' : '') + '>' + isi + '</td>';
}
function kunci(v, cls) { return '<td class="kunci ' + (cls || '') + '">' + esc(v) + '</td>'; }
function inp(r, k, v, w) { return '<input data-id="' + r.id + '" data-k="' + k + '" value="' + esc(v) + '" style="width:' + (w || 120) + 'px" onchange="simpanSel(this)">'; }
function pilihan(r, k, daftar, v) { return '<select data-id="' + r.id + '" data-k="' + k + '" onchange="simpanSel(this)" style="width:auto">' + opsi(daftar, v, '—') + '</select>'; }
function daftarOwner() { return uniq(Object.keys(REF.BIDANG).map(function (k) { return REF.BIDANG[k].owner; })).sort(); }
function daftarCraft() { return uniq(REF.CRAFT.map(function (c) { return c.craft; }).concat(Object.keys(REF.BIDANG).map(function (k) { return REF.BIDANG[k].craft; }))).sort(); }
function daftarSkill(craft) { var s = uniq(REF.CRAFT.filter(function (c) { return c.craft === craft; }).map(function (c) { return c.skill; })); return s.length ? s : ['APPRENTICE', 'JUNIOR', 'SENIOR', 'EXPERT']; }
function pgUmum() { var n = {}, best = '', m = 0; GL.forEach(function (g) { if (g.aktif && g.aktif.persongroup) n[g.aktif.persongroup] = (n[g.aktif.persongroup] || 0) + 1; }); Object.keys(n).forEach(function (k) { if (n[k] > m) { m = n[k]; best = k; } }); return best || (daftarPg().indexOf('RENHARU') >= 0 ? 'RENHARU' : daftarPg()[0]); }
function daftarPg() { return REF.PERSONGROUP.length ? REF.PERSONGROUP : ['RENHARU']; }

function barisGrup(g, ncol) {
  var rows = g.revs.filter(function (r) { return lolosStatus(r); });
  if (!rows.length) rows = [g.aktif || g.draft || g.revs[0]];
  var out = [], pertama = true;
  rows.forEach(function (r) {
    var b = basisDari(g, r), tasks = r.tasks.length ? r.tasks : [{ labors: [] }];
    var items = [];
    if (TAB === 'jp') items.push({ t: tasks[0], l: null });
    else tasks.forEach(function (t, i) {
      if (TAB === 'task') items.push({ t: t, ti: i });
      else (t.labors.length ? t.labors : [{}]).forEach(function (l, li) { items.push({ t: t, l: l, ti: i, li: li }); });
    });
    items.forEach(function (it, ii) {
      var bt = b ? (b.tasks[it.ti || 0] || {}) : null, bl = b && bt ? ((bt.labors || [])[it.li || 0] || {}) : null;
      var ed = r.status === 'DRAFT' && (it.ti || 0) === 0 && (it.li || 0) === 0;
      var h = '<tr class="' + r.status + (pertama ? ' gawal' : '') + '">';
      h += '<td class="aksi">' + (ii === 0 ? aksiBaris(g, r) : '') + '</td>';
      h += '<td>' + (pertama ? badgeDasar(g) : '') + '</td>';
      h += '<td class="jp' + (pertama ? '' : ' ulang') + '">' + (pertama ? esc(g.jpnum) : '〃') + '</td>';
      h += kunci(r.orgid);
      if (TAB === 'jp') h += kunci(r.district);
      h += kunci(r.siteid);
      h += '<td class="kunci"><b>' + r.rev + '</b></td>';
      if (TAB === 'jp') {
        h += '<td class="kunci"><span class="badge ' + ({ ACTIVE: 'g', DRAFT: 'y', REVISED: 'gr', INACTIVE: 'r' })[r.status] + '">' + r.status + '</span>' + (r.perlu_ekspor ? ' <span class="badge bl" title="Belum masuk loader">⏳ ekspor</span>' : '') + (r.status === 'DRAFT' && r.basis_rev == null ? ' <span class="badge pu">baru</span>' : '') + '</td>';
        h += sel(r, 'description', r.description, b && b.description, ed ? inp(r, 'description', r.description, 420) : esc(r.description));
        h += sel(r, 'persongroup', r.persongroup, b && b.persongroup, ed ? pilihan(r, 'persongroup', daftarPg(), r.persongroup) : esc(r.persongroup));
        h += sel(r, 'durasi', angka(r.jpduration), b && angka(b.jpduration), ed ? inp(r, 'durasi', angka(r.jpduration), 60) : angka(r.jpduration));
      } else if (TAB === 'task') {
        var t = it.t;
        h += kunci(t.jptask || '') + kunci(r.rev);
        h += sel(r, 'durasi', angka(t.taskduration), bt && angka(bt.taskduration), ed ? inp(r, 'durasi', angka(t.taskduration), 60) : angka(t.taskduration));
        h += sel(r, 'task_desc', t.task_desc, bt && bt.task_desc, ed ? inp(r, 'task_desc', t.task_desc, 320) : esc(t.task_desc));
        h += sel(r, 'ownergroup', t.ownergroup, bt && bt.ownergroup, ed ? pilihan(r, 'ownergroup', daftarOwner(), t.ownergroup) : esc(t.ownergroup));
        h += sel(r, 'longdesc', t.longdesc, bt && bt.longdesc, ed ? '<textarea data-id="' + r.id + '" data-k="longdesc" rows="8" style="width:420px" onchange="simpanSel(this)">' + esc(t.longdesc) + '</textarea>'
          : '<div class="ld" style="width:420px" onclick="this.classList.toggle(\'buka\')" title="klik untuk buka/tutup">' + esc(t.longdesc) + '</div>');
      } else {
        var l = it.l || {};
        h += kunci(it.t.jptask || '');
        h += sel(r, 'craft', l.craft, bl && bl.craft, ed ? pilihan(r, 'craft', daftarCraft(), l.craft) : esc(l.craft));
        h += sel(r, 'durasi', angka(l.laborhrs), bl && angka(bl.laborhrs), ed ? inp(r, 'durasi', angka(l.laborhrs), 60) : angka(l.laborhrs));
        h += sel(r, 'skilllevel', l.skilllevel, bl && bl.skilllevel, ed ? pilihan(r, 'skilllevel', daftarSkill(l.craft), l.skilllevel) : esc(l.skilllevel));
        h += sel(r, 'quantity', l.quantity, bl && bl.quantity, ed ? '<input type="number" min="1" data-id="' + r.id + '" data-k="quantity" value="' + esc(l.quantity) + '" style="width:60px" onchange="simpanSel(this)">' : esc(l.quantity));
      }
      out.push(h + '</tr>');
      pertama = false;
    });
  });
  if (PANEL && PANEL.jpnum === g.jpnum) out.push('<tr><td colspan="' + ncol + '" style="padding:0 4px">' + panelHtml(g) + '</td></tr>');
  return out.join('');
}
function cariRev(id) { for (var i = 0; i < DB.jp.length; i++) if (DB.jp[i].id === id) return i; return -1; }
function simpanSel(el) {
  var id = el.dataset.id, k = el.dataset.k, v = el.value, p = {};
  if (k === 'quantity' && !(parseInt(v, 10) >= 1)) { toast('QUANTITY labor minimal 1 orang.', true); var r0 = DB.jp[cariRev(id)]; el.value = labor1(r0).quantity || 1; return; }
  p[k] = v;
  panggil('simpan', { id: id, p: p }, true).then(function (rev) {
    var i = cariRev(id); if (i >= 0) DB.jp[i] = rev;
    olah();
    el.classList.add('simpan-ok'); setTimeout(function () { el.classList.remove('simpan-ok'); }, 900);
    // tandai sel berubah tanpa menggambar ulang tabel
    var g = G[rev.jpnum], b = basisDari(g, rev), td = el.closest('td');
    if (b && td) {
      var lama = { description: b.description, persongroup: b.persongroup, durasi: angka(b.jpduration), task_desc: task1(b).task_desc, ownergroup: task1(b).ownergroup, longdesc: task1(b).longdesc, craft: labor1(b).craft, skilllevel: labor1(b).skilllevel, quantity: labor1(b).quantity }[k];
      var kini = k === 'durasi' ? angka(rev.jpduration) : k === 'quantity' ? labor1(rev).quantity : el.value;
      var ubah = String(kini == null ? '' : kini) !== String(lama == null ? '' : lama);
      td.classList.toggle('ubah', ubah); td.title = ubah ? 'Sebelumnya: ' + lama : '';
    }
    if (k === 'durasi') el.value = angka(rev.jpduration);
    if (k === 'craft' && TAB === 'labor') tampil();
  }).catch(function (e) { gagal(e); tampil(); });
}
function lihatGrup(jp) {
  setTimeout(function () { var tr = Array.prototype.slice.call(document.querySelectorAll('td.jp')).filter(function (td) { return td.innerText === jp; })[0]; if (tr) tr.scrollIntoView({ block: 'center' }); }, 50);
}
function edit(jp) {
  panggil('edit', { jpnum: jp }).then(function (r) {
    toast('DRAFT rev ' + r.rev + ' siap diedit.');
    if (['AD', 'ALL', 'DRAFT', 'PENDING'].indexOf(F.status) < 0) F.status = 'AD';
    return muat().then(function () { lihatGrup(jp); });
  }).catch(gagal);
}
function aktifkan(id) {
  var r = DB.jp[cariRev(id)];
  if (!confirm('Jadikan ' + r.jpnum + ' rev ' + r.rev + ' sebagai ACTIVE?' + (r.basis_rev != null ? '\nRev ' + r.basis_rev + ' akan menjadi REVISED.' : ''))) return;
  panggil('aktifkan', { id: id }).then(function () { toast(r.jpnum + ' rev ' + r.rev + ' sekarang ACTIVE (menunggu ekspor).'); return muat().then(function () { lihatGrup(r.jpnum); }); }).catch(gagal);
}
function hapusDraft(id) {
  var r = DB.jp[cariRev(id)];
  if (!confirm('Hapus DRAFT ' + r.jpnum + ' rev ' + r.rev + '?' + (r.basis_rev != null ? '\nRev ACTIVE tetap seperti semula.' : '\nJP baru ini akan dibatalkan.'))) return;
  panggil('hapus_draft', { id: id }).then(function () { toast('DRAFT dihapus.'); if (PANEL && PANEL.jpnum === r.jpnum && r.basis_rev == null) PANEL = null; muat(); }).catch(gagal);
}
function nonaktifDariDraft(id) {
  var r = DB.jp[cariRev(id)], jp = r.jpnum;
  if (!confirm('Jadikan ' + jp + ' INACTIVE (JP tidak dipakai lagi)?\n\nPerubahan di DRAFT ini akan dibuang. Status JP menjadi INACTIVE, rev tidak berubah, dan ikut loader berikutnya.')) return;
  panggil('hapus_draft', { id: id }).then(function () { return panggil('nonaktif', { jpnum: jp }); })
    .then(function () { toast(jp + ' INACTIVE.'); muat(); }).catch(function (e) { gagal(e); muat(); });
}
function nonaktif(jp) { if (!confirm('Nonaktifkan ' + jp + '?\nStatus menjadi INACTIVE (rev tidak berubah) dan akan ikut loader.')) return; panggil('nonaktif', { jpnum: jp }).then(function () { toast(jp + ' INACTIVE.'); muat(); }).catch(gagal); }
function aktifLagi(jp) { if (!confirm('Aktifkan lagi ' + jp + '?')) return; panggil('aktif_lagi', { jpnum: jp }).then(function () { toast(jp + ' ACTIVE kembali.'); muat(); }).catch(gagal); }

// ---------------- unduh Excel per tab (format kolom loader) ----------------
function barisLoader(r, jenis) {
  if (jenis === 'jp') return [[r.jpnum, r.orgid, r.district, r.siteid, r.rev, r.status, r.description, r.persongroup, L.jamLoader(r.jpduration)]];
  var out = [];
  r.tasks.forEach(function (t) {
    if (jenis === 'task') out.push([r.jpnum, r.orgid, r.siteid, r.rev, Number(t.jptask) || t.jptask, { f: 'D' }, L.jamLoader(t.taskduration), t.task_desc, t.ownergroup, L.keMaximo(t.longdesc)]);
    else t.labors.forEach(function (l) { out.push([r.jpnum, r.orgid, r.siteid, r.rev, Number(t.jptask) || t.jptask, l.craft, L.jamLoader(l.laborhrs), l.skilllevel, l.quantity]); });
  });
  return out;
}
var HEAD = {
  jp: ['JPNUM', 'ORGID', 'DISTRICT', 'SITEID', 'PLUSCREVNUM', 'STATUS', 'DESCRIPTION', 'PERSONGROUP', 'JPDURATION'],
  task: ['JPNUM', 'ORGID', 'SITEID', 'PLUSCREVNUM', 'JOBTASK.\nJPTASK', 'JOBTASK.\nPLUSCJPREVNUM', 'JOBTASK.\nTASKDURATION', 'JOBTASK.\nDESCRIPTION', 'JOBTASK.OWNERGROUP', 'JOBTASK.DESCRIPTION_LONGDESCRIPTION'],
  labor: ['JPNUM', 'ORGID', 'SITEID', 'PLUSCREVNUM', 'JOBLABOR.\nJPTASK', 'JOBLABOR.\nCRAFT', 'JOBLABOR.\nLABORHRS', 'JOBLABOR.SKILLLEVEL', 'JOBLABOR.QUANTITY']
};
var LEBAR = { jp: [30, 8, 10, 7, 12, 10, 60, 13, 12], task: [30, 8, 7, 12, 9, 14, 13, 50, 14, 80], labor: [30, 8, 7, 12, 9, 10, 10, 13, 10] };
function sheetLoader(revs, jenis) {
  var aoa = [['MAXL-JOBPLAN', 'JOBPLAN', 'AddChange'], HEAD[jenis]], rumus = [];
  revs.forEach(function (r) { barisLoader(r, jenis).forEach(function (b) { if (b[5] && b[5].f) { rumus.push(aoa.length + 1); b[5] = r.rev; } aoa.push(b); }); });
  var ws = XLSX.utils.aoa_to_sheet(aoa);
  rumus.forEach(function (n) { ws['F' + n] = { t: 'n', v: ws['D' + n].v, f: 'D' + n }; });
  ws['!cols'] = LEBAR[jenis].map(function (w) { return { wch: w }; });
  return ws;
}
function unduhTab() {
  var revs = [];
  grupTersaring().forEach(function (g) { g.revs.forEach(function (r) { if (lolosStatus(r)) revs.push(r); }); });
  if (!revs.length) { toast('Tidak ada data untuk diunduh.', true); return; }
  var wb = XLSX.utils.book_new(), nama = { jp: '1. Jobplan', task: '2. JP Task', labor: '3. JP Labor' }[TAB];
  XLSX.utils.book_append_sheet(wb, sheetLoader(revs, TAB), nama);
  XLSX.writeFile(wb, nama.replace(/^\d\.\s*/, '').replace(/ /g, '_') + '_' + stamp() + '.xlsx');
}

// =====================================================================
// PANEL DASAR JP (FMEA / non-FMEA / perlu dicek)
// =====================================================================
function bukaPanel(jp) {
  if (PANEL && PANEL.jpnum === jp) { PANEL = null; tampil(); return; }
  PANEL = { jpnum: jp, mode: 'lihat', aset: null, pilih: {}, cari: '' };
  tampil(); lihatGrup(jp);
}
function tutupPanel() { PANEL = null; tampil(); }
function panelHtml(g) {
  var P = PANEL, h = '<div class="panel"><div class="row mb"><h2 class="grow">Dasar JP ' + esc(g.jpnum) + '</h2>' +
    '<button class="btn b1 sm" onclick="mulaiTaut()">🔗 Tautkan / ubah FDT FMEA</button> <button class="btn b6 sm" onclick="PANEL.mode=\'non\';tampil()">Dasar non-FMEA</button> <button class="btn b4 sm" onclick="tutupPanel()">✕ Tutup</button></div>';
  if (!g.dasar.length) h += '<div class="warn mb">JP ini belum punya dasar. ' + (g.p ? 'Tautkan ke FDT FMEA di unit ' + g.p.site + '-' + g.p.jenis + ' sistem ' + g.p.sistem + '.' : 'Format JPNUM tidak dikenali; gunakan pencarian aset.') + '</div>';
  else h += '<table class="t mb"><tr><th>Sumber</th><th>Aset</th><th>Failure mode</th><th>FDT</th><th>Tipe</th><th>Frekuensi</th><th>Man hour</th><th>PIC</th><th>Kondisi</th></tr>' + g.dasar.map(function (d) {
    var k = { OK: '<span class="badge g">sesuai FMEA</span>', BERUBAH: '<span class="badge o">berubah: ' + esc((d.beda || []).join(', ')) + '</span>', HILANG: '<span class="badge r">FDT hilang dari FMEA</span>', NONFMEA: '<span class="badge pu">non-FMEA</span>', TIDAK_TERBACA: '<span class="badge gr">FMEA tidak terbaca</span>' }[d.cek] || '';
    return d.sumber === 'FMEA' ? '<tr><td>FMEA</td><td class="mono">' + linkFmea(d.assetnum, esc(d.assetnum)) + '</td><td>' + esc(d.failure_mode) + '</td><td>' + esc(d.fdt) + '</td><td>' + esc(d.fdt_type) + '</td><td>' + esc(d.frequency) + '</td><td>' + esc(d.man_hour) + '</td><td>' + esc(d.pic) + '</td><td>' + k + '</td></tr>'
      : '<tr><td>' + esc(d.sumber) + '</td><td colspan="7">' + esc(d.alasan) + '</td><td>' + k + '</td></tr>';
  }).join('') + '</table>';
  var cek = g.dasar.filter(function (d) { return d.cek === 'BERUBAH' || d.cek === 'HILANG'; });
  if (cek.length && P.mode === 'lihat') h += cekHtml(g, cek);
  if (P.mode === 'taut') h += tautHtml(g);
  if (P.mode === 'non') h += '<div class="card" style="margin:0"><h3>Dasar non-FMEA (untuk JP eksisting)</h3><div class="row"><select id="nonSumber" style="width:150px">' + opsi([['OEM', 'Rekomendasi OEM'], ['REGULASI', 'Regulasi'], ['LAINNYA', 'Lainnya']], (g.dasar[0] || {}).sumber) + '</select>' +
    '<input id="nonAlasan" class="grow" placeholder="Alasan / referensi dokumen (wajib)" value="' + esc(g.dasar.filter(function (d) { return d.sumber !== 'FMEA'; }).map(function (d) { return d.alasan; })[0] || '') + '">' +
    '<button class="btn b6" onclick="simpanNon()">Simpan</button><button class="btn b4" onclick="PANEL.mode=\'lihat\';tampil()">Batal</button></div><p class="kecil mt">Menyimpan dasar non-FMEA mengganti tautan FMEA JP ini.</p></div>';
  return h + '</div>';
}
function cekHtml(g, cek) {
  var frek = cek.some(function (d) { return (d.beda || []).indexOf('frequency') >= 0; });
  var h = '<div class="card" style="margin:0 0 8px;border:2px solid #fdba74"><h3>⚠ FMEA berubah sejak JP ditautkan</h3>';
  cek.forEach(function (d) {
    if (d.cek === 'HILANG') { h += '<p class="mb"><b>' + esc(d.assetnum) + '</b> — FDT "' + esc(d.fdt) + '" tidak ada lagi di FMEA (dihapus atau namanya/failure mode-nya diubah).</p>'; return; }
    var k = d.kini || {};
    h += '<p><b>' + linkFmea(d.assetnum, esc(d.assetnum)) + '</b> — ' + esc(d.fdt) + '</p><table class="t bandingan mb"><tr><th>Kolom</th><th>Saat ditautkan</th><th>FMEA sekarang</th></tr>' +
      [['frequency', 'Frekuensi', d.frequency, k.freq], ['man hour', 'Man hour', d.man_hour, k.mh], ['tipe FDT', 'Tipe', d.fdt_type, k.type], ['PIC', 'PIC', d.pic, k.pic], ['job instruction', 'Job instruction', d.job_instruction, k.ji]]
        .filter(function (x) { return (d.beda || []).indexOf(x[0]) >= 0; })
        .map(function (x) { return '<tr><td>' + x[1] + '</td><td class="pre" style="white-space:pre-wrap">' + esc(x[2]) + '</td><td style="white-space:pre-wrap;background:#fff7ed">' + esc(x[3]) + '</td></tr>'; }).join('') + '</table>';
  });
  if (frek) h += '<div class="warn mb">Frekuensi FDT berubah. Interval JP tertanam di JPNUM, jadi disarankan <b>buat JP baru</b> dengan kode interval yang sesuai, lalu <b>nonaktifkan</b> JP ini. <button class="btn b2 sm" onclick="wzDariJp(\'' + esc(g.jpnum) + '\')">＋ Buat JP baru untuk sistem ini</button></div>';
  h += '<div class="row"><button class="btn b2 sm" onclick="sudahDicek(\'' + esc(g.jpnum) + '\')">✔ Sudah dicek — JP tetap</button>' +
    (cek.some(function (d) { return d.cek === 'BERUBAH'; }) && g.aktif && g.aktif.status === 'ACTIVE' ? '<button class="btn b5 sm" onclick="revisiDariFmea(\'' + esc(g.jpnum) + '\')">✏ Revisi JP sesuai FMEA (buat DRAFT)</button>' : '') + '</div></div>';
  return h;
}
function potretDari(d) { var k = d.kini || {}; return { id: d.id, fm: d.failure_mode, fdt: d.fdt, type: k.type, freq: k.freq, mh: k.mh, pic: k.pic, ji: k.ji, rev: k.rev }; }
function sudahDicek(jp) {
  var list = G[jp].dasar.filter(function (d) { return d.cek === 'BERUBAH' || d.cek === 'HILANG'; }).map(function (d) { return d.cek === 'HILANG' ? { id: d.id, hapus: 'ya' } : potretDari(d); });
  if (list.some(function (x) { return x.hapus; }) && !confirm('Tautan ke FDT yang sudah hilang dari FMEA akan dilepas. Lanjut?')) return;
  panggil('dasar_cek', { list: list }).then(function () { toast('Dasar ' + jp + ' diperbarui.'); muat(); }).catch(gagal);
}
function revisiDariFmea(jp) {
  var items = G[jp].dasar.filter(function (x) { return x.sumber === 'FMEA' && x.cek !== 'HILANG'; }).map(function (x) {
    var k = x.kini || {};
    return { asset: x.assetnum, fdt: x.fdt, ji: x.kini ? k.ji : x.job_instruction, mh: x.kini ? k.mh : x.man_hour, pmt: k.pmt || '' };
  }), mh = L.usulanDurasi(items);
  if (!confirm('Buat DRAFT revisi ' + jp + ' dengan durasi, jumlah orang, dan langkah kerja dari FDT terbaru?\nSemua tetap bisa diedit sebelum dijadikan ACTIVE.')) return;
  var isi = { longdesc: L.langkahDariFdt(items, REF.TEMPLATE) };
  if (mh.jam) isi.durasi = String(mh.jam);
  if (mh.qty) isi.quantity = String(mh.qty);
  panggil('edit', { jpnum: jp }).then(function (r) { return panggil('simpan', { id: r.id, p: isi }); })
    .then(function () { return panggil('dasar_cek', { list: G[jp].dasar.filter(function (x) { return x.cek === 'BERUBAH'; }).map(potretDari) }); })
    .then(function () { toast('DRAFT revisi dibuat dari FDT terbaru. Periksa lalu Jadikan ACTIVE.'); F.status = 'AD'; F.dasar = ''; F.q = jp; F.hal = 0; return muat().then(function () { lihatGrup(jp); }); }).catch(gagal);
}
function simpanNon() {
  var alasan = $('nonAlasan').value.trim(); if (!alasan) { toast('Alasan / referensi wajib diisi.', true); return; }
  panggil('dasar_simpan', { jpnum: PANEL.jpnum, list: [{ sumber: $('nonSumber').value, alasan: alasan }] }).then(function () { PANEL.mode = 'lihat'; toast('Dasar disimpan.'); muat(); }).catch(gagal);
}
// --- tautkan FDT ---
function mulaiTaut() {
  var g = G[PANEL.jpnum];
  PANEL.mode = 'taut'; PANEL.pilih = {};
  g.dasar.forEach(function (d) { if (d.sumber === 'FMEA' && d.cek !== 'HILANG') PANEL.pilih[d.fp] = { asset: d.assetnum, fp: d.fp, fm: d.failure_mode, fdt: d.fdt, type: d.fdt_type, freq: d.frequency, mh: d.man_hour, pic: d.pic, ji: d.job_instruction, rev: d.fmea_rev }; });
  if (g.p) muatAset({ site: g.p.site, jenis: jenisUnit(g.p.site, g.p.jenis), sistem: g.p.sistem }); else { PANEL.aset = []; tampil(); }
}
/** JPNUM lama dengan kode jenis di luar daftar unit (mis. TP) → pakai jenis unit site tsb */
function jenisUnit(site, jenis) {
  if (REF.UNIT.some(function (u) { return u.site === site && u.jenis === jenis; })) return jenis;
  var u = REF.UNIT.filter(function (x) { return x.site === site; });
  return u.length === 1 ? u[0].jenis : jenis;
}
function muatAset(a) { panggil('fmea_aset', a).then(function (x) { PANEL.aset = x; tampil(); lihatGrup(PANEL.jpnum); }).catch(gagal); }
function cariAsetPanel() { var q = $('pnCari').value.trim(); if (!q) return; panggil('fmea_cari', { q: q }).then(function (x) { PANEL.aset = x; tampil(); lihatGrup(PANEL.jpnum); }).catch(gagal); }
var TERTAUT = function () { var m = {}; DB.dasar.forEach(function (d) { if (d.sumber === 'FMEA') (m[d.fp] = m[d.fp] || []).push(d.jpnum); }); return m; };
function daftarFdtHtml(aset, pilih, bidang, jenis, aksiKlik, hariJp) {
  if (aset === null) return '<p class="kecil">Memuat FMEA…</p>';
  if (!aset.length) return '<div class="warn">Tidak ada aset FMEA untuk pilihan ini.</div>';
  var pic = bidang && REF.BIDANG[jenis + '|' + bidang] ? REF.BIDANG[jenis + '|' + bidang].pic.toUpperCase() : '', tt = TERTAUT(), h = '';
  aset.forEach(function (x) {
    var items = x.items.slice().sort(function (a, b) { return ((b.pic.toUpperCase() === pic) - (a.pic.toUpperCase() === pic)) || ((['PM', 'PDM'].indexOf(b.type) >= 0) - (['PM', 'PDM'].indexOf(a.type) >= 0)); });
    h += '<div class="aset">' + linkFmea(x.asset, esc(x.asset) + ' — ' + esc(x.desc)) + ' <span class="kecil">FMEA rev ' + esc(x.rev) + '</span></div>';
    if (!items.length) h += '<p class="kecil">FMEA aset ini belum berisi FDT.</p>';
    items.forEach(function (i) {
      var on = !!pilih[i.fp], cocok = pic && i.pic.toUpperCase() === pic, hari = L.frekHari(i.freq), lain = (tt[i.fp] || []).filter(function (j) { return j !== (PANEL && PANEL.jpnum); });
      h += '<label class="fdt ' + (on ? 'pilih' : '') + (pic && !cocok ? ' lain' : '') + '" style="font-weight:400"><input type="checkbox" ' + (on ? 'checked' : '') + ' onchange="' + aksiKlik + '(\'' + esc(x.asset) + '\',\'' + i.fp + '\',this.checked)">' +
        '<div class="grow"><b>' + esc(i.fdt) + '</b> <span class="badge ' + (['PM', 'PDM'].indexOf(i.type) >= 0 ? 'g' : 'gr') + '">' + esc(i.type || '-') + '</span> ' + (cocok ? '<span class="badge bl">' + esc(i.pic) + '</span>' : '<span class="kecil">' + esc(i.pic) + '</span>') +
        '<div class="kecil">FM: ' + esc(i.fm) + ' · Frekuensi: ' + esc(i.freq || '-') + (hari ? ' (' + hari + ' hari)' : '') + ' · Man hour: ' + esc(i.mh || '-') + '</div>' +
        (hariJp && hari && hari !== hariJp ? '<div class="kecil" style="color:#b45309">⚠ frekuensi ' + hari + ' hari ≠ interval JP ' + hariJp + ' hari</div>' : '') +
        (lain.length ? '<div class="kecil" style="color:#7c3aed">sudah dipakai di: ' + esc(lain.join(', ')) + '</div>' : '') + '</div></label>';
    });
  });
  return h;
}
function itemDari(aset, asset, fp) { var x = aset.filter(function (a) { return a.asset === asset; })[0]; var i = x && x.items.filter(function (t) { return t.fp === fp; })[0]; return i ? { asset: asset, fp: fp, fm: i.fm, fdt: i.fdt, type: i.type, freq: i.freq, mh: i.mh, pic: i.pic, ji: i.ji, pmt: i.pmt, rev: x.rev } : null; }
function cekSatuFdt(pilih) { return ''; }  // 1 JP boleh beberapa FDT dari beberapa aset
function klikTaut(asset, fp, on) {
  if (on) PANEL.pilih[fp] = itemDari(PANEL.aset, asset, fp); else delete PANEL.pilih[fp];
  tampil();
}
function tautHtml(g) {
  var n = Object.keys(PANEL.pilih).length, salah = cekSatuFdt(PANEL.pilih), hari = g.p ? (REF.INTERVAL[g.p.kode] || L.INTERVAL_LAMA[g.p.kode]) : null;
  return '<div class="card" style="margin:0"><div class="row mb"><h3 class="grow">Pilih FDT dasar ' + (g.p ? '(unit ' + g.p.site + '-' + g.p.jenis + ', sistem ' + g.p.sistem + ', bidang ' + g.p.bidang + ')' : '') + '</h3>' +
    '<input id="pnCari" style="width:260px" placeholder="cari aset lain (nomor / deskripsi)" onkeydown="if(event.key===\'Enter\')cariAsetPanel()"><button class="btn b4 sm" onclick="cariAsetPanel()">Cari</button></div>' +
    '<div id="daftarFdt" style="max-height:420px;overflow:auto">' + daftarFdtHtml(PANEL.aset, PANEL.pilih, g.p && g.p.bidang, g.p && g.p.jenis, 'klikTaut', hari) + '</div>' +
    (salah ? '<div class="err mt">' + esc(salah) + '</div>' : '') +
    '<div class="row mt"><b>' + n + ' FDT dipilih</b><span class="grow"></span><button class="btn b1" ' + (salah ? 'disabled' : '') + ' onclick="simpanTaut()">💾 Simpan tautan</button><button class="btn b4" onclick="PANEL.mode=\'lihat\';tampil()">Batal</button></div></div>';
}
function simpanTaut() {
  var list = Object.keys(PANEL.pilih).map(function (k) { var x = PANEL.pilih[k]; return Object.assign({ sumber: 'FMEA' }, x); });
  if (!list.length && !confirm('Tidak ada FDT dipilih. Hapus semua dasar JP ini?')) return;
  panggil('dasar_simpan', { jpnum: PANEL.jpnum, list: list }).then(function () { PANEL.mode = 'lihat'; toast('Tautan FMEA disimpan.'); muat(); }).catch(gagal);
}

// =====================================================================
// JP BARU (wizard di atas tabel): nomor → FDT → isi → DRAFT rev 0
// =====================================================================
function wzBuka(pre) {
  var u = REF.UNIT[0] || { site: '', jenis: '' };
  WZ = Object.assign({ langkah: 1, site: u.site, jenis: u.jenis, bidang: 'PMM', sistem: '', kode: '', sistemList: null, aset: null, pilih: {}, isi: null }, pre || {});
  TAB = 'jp'; tampil(); muatSistem(); window.scrollTo(0, 0);
}
function wzDariJp(jp) { var p = G[jp].p; wzBuka(p ? { site: p.site, jenis: p.jenis, bidang: p.bidang, sistem: p.sistem } : {}); }
function wzTutup() { WZ = null; tampil(); }
function muatSistem() { WZ.sistemList = null; panggil('fmea_sistem', { site: WZ.site, jenis: WZ.jenis }, true).then(function (x) { if (!WZ) return; WZ.sistemList = x; tampil(); }).catch(function (e) { if (WZ) { WZ.sistemList = []; tampil(); } gagal(e); }); }
function wzNomor() {
  if (!WZ.site || !WZ.sistem || !WZ.kode) return null;
  var u = L.urutBerikut(Object.keys(G), WZ.site, WZ.jenis, WZ.sistem);
  return { jp: L.susunJp(WZ.site, WZ.jenis, WZ.bidang, WZ.sistem, u.urut, WZ.kode), u: u };
}
function wzSet(k, v) {
  WZ[k] = v;
  if (k === 'unit') { var p = v.split('|'); WZ.site = p[0]; WZ.jenis = p[1]; WZ.sistem = ''; muatSistem(); }
  if (k === 'sistem') WZ.sistem = String(v || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  tampil();
}
function wzLangkah(n) {
  if (n === 2) {
    if (!wzNomor()) { toast('Lengkapi unit, bidang, sistem, dan interval.', true); return; }
    WZ.aset = null; WZ.langkah = 2; tampil();
    panggil('fmea_aset', { site: WZ.site, jenis: WZ.jenis, sistem: WZ.sistem }, true).then(function (x) { WZ.aset = x; tampil(); }).catch(gagal);
    return;
  }
  if (n === 3) {
    var k = Object.keys(WZ.pilih); if (!k.length) { toast('Pilih minimal satu FDT sebagai dasar JP.', true); return; }
    if (cekSatuFdt(WZ.pilih)) { toast(cekSatuFdt(WZ.pilih), true); return; }
    if (!WZ.isi || WZ.isiDari !== k.sort().join()) { WZ.isi = isiUsulan(); WZ.isiDari = k.sort().join(); }
  }
  WZ.langkah = n; tampil();
}
function klikWz(asset, fp, on) { if (on) WZ.pilih[fp] = itemDari(WZ.aset, asset, fp); else delete WZ.pilih[fp]; tampil(); }
function kataSama(desc) {
  var ds = desc.map(function (d) { return L.bersih(d).toUpperCase().replace(/#\s*\d+/g, '').replace(/\s+/g, ' ').trim(); }).filter(String);
  if (!ds.length) return '';
  var w = ds[0].split(' ');
  return w.filter(function (x) { return ds.every(function (d) { return (' ' + d + ' ').indexOf(' ' + x + ' ') >= 0; }); }).join(' ');
}
function isiUsulan() {
  var semua = Object.keys(WZ.pilih).map(function (k) { return WZ.pilih[k]; }), it = semua[0], bd = REF.BIDANG[WZ.jenis + '|' + WZ.bidang] || {}, hari = REF.INTERVAL[WZ.kode] || '';
  var nama = L.kelompokFdt(semua).map(function (x) { return L.bersih(x.fdt); });
  var desAset = uniq(Object.keys(WZ.pilih).map(function (k) { var a = WZ.aset.filter(function (x) { return x.asset === WZ.pilih[k].asset; })[0]; return a ? a.desc : ''; }));
  var mh = L.usulanDurasi(semua);
  return {
    description: ('PM PLT' + WZ.jenis.charAt(1) + ' ' + (bd.label || '') + ' ' + (kataSama(desAset) || it.fdt) + ' - ' + hari + 'D').replace(/\s+/g, ' '),
    persongroup: pgUmum(), durasi: mh.jam ? String(mh.jam) : '', task_desc: nama.join(' & ').slice(0, 100), ownergroup: bd.owner || '',
    longdesc: L.langkahDariFdt(semua, REF.TEMPLATE), craft: bd.craft || '', skilllevel: 'JUNIOR', quantity: String(mh.qty || 2)
  };
}
function wzHtml() {
  var n = wzNomor(), st = function (i, t) { return '<div class="' + (WZ.langkah === i ? 'on' : WZ.langkah > i ? 'ok' : '') + '">' + i + '. ' + t + '</div>'; };
  var h = '<div class="panel mb"><div class="row mb"><h2 class="grow">＋ JP Baru</h2><button class="btn b4 sm" onclick="wzTutup()">✕ Tutup</button></div><div class="langkah">' + st(1, 'Nomor JP') + st(2, 'Pilih FDT dasar') + st(3, 'Isi & simpan DRAFT') + '</div>';
  if (WZ.langkah === 1) {
    var unitOps = REF.UNIT.map(function (u) { return [u.site + '|' + u.jenis, u.site + '-' + u.jenis + ' · ' + u.nama]; });
    var sis = (WZ.sistemList || []).map(function (s) { return '<option value="' + esc(s.sistem) + '">' + esc(s.sistem + ' — ' + s.contoh + ' (' + s.aset + ' aset, ' + s.fdt + ' FDT PM/PDM)') + '</option>'; }).join('');
    h += '<div class="g5"><div><label>Unit (site-jenis)</label><select onchange="wzSet(\'unit\',this.value)">' + opsi(unitOps, WZ.site + '|' + WZ.jenis) + '</select></div>' +
      '<div><label>Bidang</label><select onchange="wzSet(\'bidang\',this.value)">' + opsi(L.BIDANG.map(function (b) { return [b, b + ' · ' + ((REF.BIDANG[WZ.jenis + '|' + b] || {}).label || '')]; }), WZ.bidang) + '</select></div>' +
      '<div><label>Sistem (KKS 3 huruf)</label><input list="dlSis" value="' + esc(WZ.sistem) + '" placeholder="' + (WZ.sistemList ? 'pilih / ketik' : 'memuat FMEA…') + '" onchange="wzSet(\'sistem\',this.value)"><datalist id="dlSis">' + sis + '</datalist></div>' +
      '<div><label>Interval</label><select onchange="wzSet(\'kode\',this.value)">' + opsi(Object.keys(REF.INTERVAL).sort().map(function (k) { return [k, k + ' · ' + REF.INTERVAL[k] + ' hari']; }), WZ.kode, '— pilih —') + '</select></div>' +
      '<div><label>Nomor urut</label><input readonly value="' + (n ? n.u.urut + ' (terakhir ' + (n.u.terakhir || '-') + ')' : '') + '"></div></div>';
    h += '<div class="mt">' + (n ? '<div class="jpbesar">' + esc(n.jp) + '</div><p class="kecil">Urut = nomor terbesar di unit ' + WZ.site + '-' + WZ.jenis + ' sistem ' + WZ.sistem + ' + 1 (semua bidang & interval). ' + (n.u.dipakai.length ? 'Sudah dipakai: ' + esc(n.u.dipakai.slice(-8).join(', ')) + (n.u.dipakai.length > 8 ? ' …' : '') : 'Belum ada JP di sistem ini.') + '</p>' : '<p class="kecil">Lengkapi pilihan untuk membentuk nomor JP.</p>') + '</div>';
    h += '<div class="row mt"><span class="grow"></span><button class="btn b1" onclick="wzLangkah(2)">Lanjut: pilih FDT ›</button></div>';
  } else if (WZ.langkah === 2) {
    var salah = cekSatuFdt(WZ.pilih);
    h += '<div class="jpbesar mb">' + esc(n.jp) + '</div><p class="kecil mb">FDT dari FMEA aset unit ' + WZ.site + '-' + WZ.jenis + ' sistem ' + WZ.sistem + '. FDT bidang ' + WZ.bidang + ' di atas. Boleh pilih beberapa FDT dari beberapa aset; perhatikan tanda ⚠ bila frekuensi FDT berbeda dengan interval JP.</p>' +
      '<div id="daftarFdt" style="max-height:440px;overflow:auto">' + daftarFdtHtml(WZ.aset, WZ.pilih, WZ.bidang, WZ.jenis, 'klikWz', REF.INTERVAL[WZ.kode]) + '</div>' +
      (salah ? '<div class="err mt">' + esc(salah) + '</div>' : '') +
      '<div class="row mt"><button class="btn b4" onclick="wzLangkah(1)">‹ Kembali</button><span class="grow"></span><b>' + Object.keys(WZ.pilih).length + ' FDT dipilih</b><button class="btn b1" ' + (salah ? 'disabled' : '') + ' onclick="wzLangkah(3)">Lanjut: isi JP ›</button></div>';
  } else {
    var I = WZ.isi, f = function (k, lbl, el) { return '<div><label>' + lbl + '</label>' + el + '</div>'; }, ti = function (k, w) { return '<input value="' + esc(I[k]) + '" oninput="WZ.isi.' + k + '=this.value">'; };
    h += '<div class="jpbesar mb">' + esc(n.jp) + '</div><p class="kecil mb">Isian diambil dari ' + L.kelompokFdt(Object.keys(WZ.pilih).map(function (k) { return WZ.pilih[k]; })).length + ' FDT terpilih (durasi = jumlah man hour tiap FDT) — semua tetap bisa diubah.</p>' +
      '<div class="g2">' + f('description', 'DESCRIPTION (Job Plan)', ti('description')) + f('task_desc', 'JOBTASK.DESCRIPTION', ti('task_desc')) + '</div>' +
      '<div class="g4 mt">' + f('durasi', 'Durasi (jam) — JPDURATION = TASKDURATION = LABORHRS', ti('durasi')) +
      f('quantity', 'QUANTITY (orang)', '<input type="number" min="1" value="' + esc(I.quantity) + '" oninput="WZ.isi.quantity=this.value">') +
      f('persongroup', 'PERSONGROUP', '<select onchange="WZ.isi.persongroup=this.value">' + opsi(daftarPg(), I.persongroup) + '</select>') +
      f('ownergroup', 'OWNERGROUP', '<select onchange="WZ.isi.ownergroup=this.value">' + opsi(daftarOwner(), I.ownergroup) + '</select>') + '</div>' +
      '<div class="g4 mt">' + f('craft', 'CRAFT', '<select onchange="WZ.isi.craft=this.value;tampil()">' + opsi(daftarCraft(), I.craft) + '</select>') +
      f('skilllevel', 'SKILLLEVEL', '<select onchange="WZ.isi.skilllevel=this.value">' + opsi(daftarSkill(I.craft), I.skilllevel) + '</select>') + '</div>' +
      '<div class="mt"><label>LONGDESCRIPTION (ketik biasa; diubah ke format &lt;br/&gt; saat ekspor)</label><textarea rows="14" oninput="WZ.isi.longdesc=this.value">' + esc(I.longdesc) + '</textarea></div>' +
      '<div class="row mt"><button class="btn b4" onclick="wzLangkah(2)">‹ Kembali</button><span class="grow"></span><button class="btn b2" onclick="wzSimpan()">💾 Simpan sebagai DRAFT rev 0</button></div>';
  }
  return h + '</div>';
}
function wzSimpan() {
  var n = wzNomor(), I = WZ.isi, u = REF.UNIT.filter(function (x) { return x.site === WZ.site && x.jenis === WZ.jenis; })[0] || {};
  if (!(parseInt(I.quantity, 10) >= 1)) { toast('QUANTITY minimal 1 orang.', true); return; }
  if (!(parseFloat(String(I.durasi).replace(',', '.')) > 0)) { toast('Durasi harus diisi (jam).', true); return; }
  var p = Object.assign({ jpnum: n.jp, district: u.district || WZ.site }, I, { dasar: Object.keys(WZ.pilih).map(function (k) { return WZ.pilih[k]; }) });
  panggil('jp_baru', { p: p }).then(function () {
    toast(n.jp + ' dibuat sebagai DRAFT rev 0. Periksa lalu Jadikan ACTIVE.');
    WZ = null; F.status = 'AD'; F.q = n.jp; F.dasar = ''; F.district = ''; F.hal = 0; muat();
  }).catch(gagal);
}

// =====================================================================
// EKSPOR LOADER
// =====================================================================
function tEkspor() {
  $('isi').innerHTML = '<div class="card"><p class="kecil">Memuat…</p></div>';
  panggil('pending', {}, true).then(function (p) { PENDING = p; gambarEkspor(); }).catch(gagal);
}
function gambarEkspor() {
  var p = PENDING, nDraft = GL.filter(function (g) { return g.draft; }).length;
  var baris = function (r) { return '<tr><td class="mono">' + esc(r.jpnum) + '</td><td>' + r.rev + '</td><td>' + r.status + '</td><td>' + esc(r.description) + '</td><td>' + (r.jenis_ubah === 'STATUS' ? 'perubahan status' : r.status === 'REVISED' ? 'rev lama' : r.basis_rev == null ? 'JP baru' : 'revisi dari rev ' + r.basis_rev) + '</td></tr>'; };
  $('isi').innerHTML = '<div class="card"><h2>Ekspor Loader Maximo</h2><p class="sub mb">Satu file Excel: sheet ACTIVE (1. Jobplan, 2. JP Task, 3. JP Labor) lalu sheet REVISED (1. Jobplan REVISED, 2. JP Task REVISED, 3. JP Labor REVISED). PM Modul menyusul.</p>' +
    '<div class="info mb"><b>Urutan load di EAM:</b> load sheet <b>REVISED</b> dahulu (status JP lama diganti REVISED), baru sheet ACTIVE. JP baru (rev 0) dan perubahan status hanya ada di sheet ACTIVE.</div>' +
    (nDraft ? '<div class="warn mb">' + nDraft + ' JP masih DRAFT dan tidak ikut loader sampai dijadikan ACTIVE. <a href="#" onclick="keJp(\'DRAFT\',\'\');return false;">Lihat DRAFT</a></div>' : '') +
    '<div class="row mb"><b>' + p.aktif.length + ' JP di sheet ACTIVE · ' + p.revised.length + ' JP di sheet REVISED</b><span class="grow"></span>' +
    '<button class="btn b4" ' + (p.aktif.length ? '' : 'disabled') + ' onclick="buatLoader(PENDING,\'PRATINJAU_Loader_\'+stamp())">👁 Unduh pratinjau</button>' +
    '<button class="btn b2" ' + (p.aktif.length ? '' : 'disabled') + ' onclick="ekspor()">📤 Ekspor &amp; tandai sudah diekspor</button></div>' +
    '<div class="scroll" style="max-height:360px"><table class="t"><tr><th>JPNUM</th><th>REV</th><th>STATUS</th><th>DESCRIPTION</th><th>Keterangan</th></tr>' +
    (p.aktif.length ? '<tr><td colspan="5" style="background:#dcfce7;font-weight:700">Sheet ACTIVE</td></tr>' + p.aktif.map(baris).join('') : '<tr><td colspan="5" class="kecil">Tidak ada perubahan yang menunggu ekspor.</td></tr>') +
    (p.revised.length ? '<tr><td colspan="5" style="background:#f1f5f9;font-weight:700">Sheet REVISED</td></tr>' + p.revised.map(baris).join('') : '') + '</table></div></div>' +
    '<div class="card"><div class="row mb"><h2 class="grow">Riwayat ekspor</h2><button class="btn b7 sm" onclick="unduhRiwayat()">⬇ Unduh Excel</button></div><table class="t"><tr><th>Nomor</th><th>Waktu</th><th>Oleh</th><th>Jumlah JP</th><th></th></tr>' +
    (DB.batch.map(function (b) { return '<tr><td class="mono">' + esc(b.nomor) + '</td><td>' + tgl(b.waktu) + '</td><td>' + esc(b.oleh) + '</td><td>' + b.jumlah + '</td><td><button class="btn b4 sm" onclick="unduhBatch(\'' + b.id + '\')">⬇ Unduh ulang</button></td></tr>'; }).join('') || '<tr><td colspan="5" class="kecil">Belum ada.</td></tr>') + '</table></div>';
}
function ekspor() {
  if (!confirm('Ekspor ' + PENDING.aktif.length + ' JP ke file loader dan tandai sudah diekspor?\nFile bisa diunduh ulang dari Riwayat ekspor.')) return;
  panggil('ekspor', {}).then(function (b) { buatLoader(b.isi, b.nomor); toast('Loader ' + b.nomor + ' dibuat.'); return muat(); }).catch(gagal);
}
function unduhBatch(id) { panggil('batch', { id: id }).then(function (b) { buatLoader(b.isi, b.nomor); }).catch(gagal); }
function unduhRiwayat() {
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Nomor', 'Waktu', 'Oleh', 'Jumlah JP']].concat(DB.batch.map(function (b) { return [b.nomor, tgl(b.waktu), b.oleh, b.jumlah]; }))), 'Riwayat Ekspor');
  XLSX.writeFile(wb, 'Riwayat_Ekspor_' + stamp() + '.xlsx');
}
function buatLoader(isi, nama) {
  var aktif = isi.aktif || [], rev = (isi.revised || []).map(function (r) { return Object.assign({}, r, { status: 'REVISED' }); });
  var penuh = aktif.filter(function (r) { return r.jenis_ubah !== 'STATUS'; });
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetLoader(aktif, 'jp'), '1. Jobplan');
  XLSX.utils.book_append_sheet(wb, sheetLoader(penuh, 'task'), '2. JP Task');
  XLSX.utils.book_append_sheet(wb, sheetLoader(penuh, 'labor'), '3. JP Labor');
  XLSX.utils.book_append_sheet(wb, sheetLoader(rev, 'jp'), '1. Jobplan REVISED');
  XLSX.utils.book_append_sheet(wb, sheetLoader(rev, 'task'), '2. JP Task REVISED');
  XLSX.utils.book_append_sheet(wb, sheetLoader(rev, 'labor'), '3. JP Labor REVISED');
  var pt = XLSX.utils.aoa_to_sheet([['Petunjuk load ke EAM — ' + nama], [],
    ['1', 'Load sheet REVISED terlebih dahulu: 1. Jobplan REVISED → 2. JP Task REVISED → 3. JP Labor REVISED (' + rev.length + ' JP).'],
    ['', 'Rev lama harus berstatus REVISED dulu; bila masih ACTIVE, rev baru tidak bisa dipakai. Perubahan status di EAM dilakukan manual.'],
    ['2', 'Lalu load sheet ACTIVE: 1. Jobplan → 2. JP Task → 3. JP Labor (' + aktif.length + ' JP).'],
    ['3', 'JP baru (rev 0) dan perubahan status (INACTIVE / aktif lagi) hanya ada di sheet ACTIVE; perubahan status hanya di 1. Jobplan.'], [],
    ['Ringkasan', aktif.filter(function (r) { return r.basis_rev == null && r.jenis_ubah !== 'STATUS'; }).length + ' JP baru, ' + rev.length + ' revisi, ' + (aktif.length - penuh.length) + ' perubahan status.']]);
  pt['!cols'] = [{ wch: 12 }, { wch: 120 }];
  XLSX.utils.book_append_sheet(wb, pt, 'Petunjuk');
  XLSX.writeFile(wb, nama + '.xlsx');
}

// =====================================================================
// REFERENSI (lihat + impor)
// =====================================================================
var KOL_REF = { UNIT: ['Site', 'Jenis', 'District', '', '', 'Nama'], BIDANG: ['Jenis', 'Bidang', 'OWNERGROUP', 'CRAFT', 'PIC di FMEA', 'Label deskripsi'], INTERVAL: ['Kode', '', 'Hari', '', '', 'Keterangan'], CRAFT: ['Craft', 'Skill level', '', '', '', 'Deskripsi'], PERSONGROUP: ['Person group', '', '', '', '', 'Deskripsi'], TEMPLATE: ['Bagian', '', '', '', '', 'Isi'] };
function tRef() {
  var jenis = uniq(DB.ref.map(function (x) { return x.jenis; }));
  $('isi').innerHTML = '<div class="card"><div class="row mb"><h2 class="grow">Referensi</h2><button class="btn b7" onclick="unduhRef()">⬇ Unduh Excel</button>' +
    '<label class="btn b1" style="margin:0;color:#fff">⬆ Impor Excel<input type="file" accept=".xlsx,.xls" class="hidden" onchange="imporRef(this.files[0]);this.value=\'\'"></label></div>' +
    '<p class="sub mb">Impor: file hasil "Unduh Excel" di sini (kolom jenis, kode, kode2, nilai1, nilai2, nilai3, deskripsi — jenis yang ada di file diganti seluruhnya), atau file template loader yang punya sheet <b>code</b> (Craft/Skill, Interval, Person Group).</p>' +
    jenis.map(function (j) {
      var k = KOL_REF[j] || ['kode', 'kode2', 'nilai1', 'nilai2', 'nilai3', 'deskripsi'], idx = [0, 1, 2, 3, 4, 5].filter(function (i) { return k[i]; });
      var rows = DB.ref.filter(function (x) { return x.jenis === j; });
      return '<h3>' + esc(j) + ' <span class="kecil">(' + rows.length + ')</span></h3><div class="scroll mb" style="max-height:300px"><table class="t"><tr>' + idx.map(function (i) { return '<th>' + k[i] + '</th>'; }).join('') + '</tr>' +
        rows.map(function (x) { var v = [x.kode, x.kode2, x.nilai1, x.nilai2, x.nilai3, x.deskripsi]; return '<tr>' + idx.map(function (i) { return '<td style="white-space:pre-wrap">' + esc(v[i]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
    }).join('') + '</div>';
}
function unduhRef() {
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['jenis', 'kode', 'kode2', 'nilai1', 'nilai2', 'nilai3', 'deskripsi']].concat(DB.ref.map(function (x) { return [x.jenis, x.kode, x.kode2, x.nilai1, x.nilai2, x.nilai3, x.deskripsi]; }))), 'referensi');
  XLSX.writeFile(wb, 'Referensi_MS_' + stamp() + '.xlsx');
}
function bacaFile(file) { return file.arrayBuffer().then(function (b) { return XLSX.read(b, { type: 'array', cellFormula: false }); }); }
function imporRef(file) {
  if (!file) return;
  bacaFile(file).then(function (wb) {
    var rows = [], jenis = [];
    var code = wb.SheetNames.filter(function (n) { return n.trim().toLowerCase() === 'code'; })[0];
    if (code) {
      var a = XLSX.utils.sheet_to_json(wb.Sheets[code], { header: 1, defval: '' }).slice(1);
      a.forEach(function (r) {
        if (String(r[0]).trim()) rows.push({ jenis: 'CRAFT', kode: String(r[0]).trim(), kode2: String(r[1]).trim(), deskripsi: String(r[2]).trim() });
        if (String(r[14]).trim()) rows.push({ jenis: 'PERSONGROUP', kode: String(r[14]).trim(), deskripsi: String(r[15]).trim() });
      });
      jenis = ['CRAFT', 'PERSONGROUP'];
    } else {
      XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }).forEach(function (r) {
        var j = String(r.jenis || '').trim().toUpperCase(); if (!j) return;
        rows.push({ jenis: j, kode: String(r.kode), kode2: String(r.kode2), nilai1: String(r.nilai1), nilai2: String(r.nilai2), nilai3: String(r.nilai3), deskripsi: String(r.deskripsi) });
        if (jenis.indexOf(j) < 0) jenis.push(j);
      });
    }
    if (!rows.length) throw new Error('Tidak ada baris referensi yang terbaca.');
    if (!confirm('Ganti referensi ' + jenis.join(', ') + ' dengan ' + rows.length + ' baris dari file?')) return;
    return panggil('impor_ref', { rows: rows, jenis: jenis }).then(function (r) { toast(r.masuk + ' baris referensi diimpor.'); muat(); });
  }).catch(gagal);
}

// =====================================================================
// IMPOR DATA (admin): baseline JP dari file loader, FMEA CSV
// =====================================================================
var IMP = null;
function tImpor() {
  $('isi').innerHTML = '<div class="card"><h2>Impor baseline Job Plan</h2><p class="sub mb">File loader Maximo (.xlsx) berisi sheet Jobplan, JP Task, JP Labor. Per JPNUM diambil rev tertinggi; status ACTIVE (atau INACTIVE bila tertulis INACTIVE). JP yang sudah ada dilewati. JP eksisting masuk sebagai baseline "Tanpa dasar".</p>' +
    '<div class="row mb"><input type="file" accept=".xlsx,.xls" style="width:auto" onchange="bacaBaseline(this.files[0])"><label style="display:flex;gap:4px;align-items:center;margin:0"><input type="checkbox" id="impReset"> hapus semua data JP lama dulu (reset)</label></div>' +
    '<div id="impHasil">' + (IMP ? impHtml() : '') + '</div></div>' +
    '<div class="card"><h2>Impor FMEA (CSV) — cadangan</h2>' + (DB.fmea.sumber === 'Google (langsung)' ? '<div class="info">FMEA dibaca langsung dari Google; impor CSV tidak diperlukan.</div>' :
      '<p class="sub mb">Bila akses Google belum disiapkan: unduh sheet <b>Master_Asset</b> dan <b>Riwayat_FMEA</b> dari spreadsheet FMEA sebagai CSV, lalu impor di sini (baris pertama = judul kolom).</p>' +
      '<div class="g2"><div><label>Master_Asset.csv</label><input type="file" id="fmM" accept=".csv,.xlsx"></div><div><label>Riwayat_FMEA.csv</label><input type="file" id="fmR" accept=".csv,.xlsx"></div></div><div class="row mt"><button class="btn b1" onclick="imporFmea()">⬆ Impor FMEA</button></div>') + '</div>';
}
function cariSheet(wb, uji) {
  for (var i = 0; i < wb.SheetNames.length; i++) {
    var a = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[i]], { header: 1, defval: '', raw: true });
    for (var r = 0; r < Math.min(6, a.length); r++) {
      var h = a[r].map(function (x) { return String(x).replace(/\s+/g, '').toUpperCase(); });
      if (h[0] === 'JPNUM' && uji(h)) return { nama: wb.SheetNames[i], head: h, data: a.slice(r + 1) };
    }
  }
  return null;
}
function kol(h, nama) { for (var i = 0; i < h.length; i++) if (h[i].replace(/^JOB(TASK|LABOR)\./, '') === nama) return i; return -1; }
function bacaBaseline(file) {
  if (!file) return;
  bacaFile(file).then(function (wb) {
    var sj = cariSheet(wb, function (h) { return h.indexOf('JPDURATION') >= 0; }), st = cariSheet(wb, function (h) { return h.join().indexOf('TASKDURATION') >= 0; }), sl = cariSheet(wb, function (h) { return h.join().indexOf('LABORHRS') >= 0; });
    if (!sj) throw new Error('Sheet Jobplan (kolom JPNUM … JPDURATION) tidak ditemukan.');
    var jp = {}, v = function (r, h, n) { var i = kol(h, n); return i < 0 ? '' : r[i]; }, maxRev = {};
    var catat = function (j, rev) { if (rev !== '' && !isNaN(rev)) maxRev[j] = Math.max(maxRev[j] == null ? -1 : maxRev[j], Number(rev)); };
    sj.data.forEach(function (r) {
      var j = String(v(r, sj.head, 'JPNUM')).trim(); if (!j) return; var rev = Number(v(r, sj.head, 'PLUSCREVNUM')) || 0; catat(j, rev);
      if (!jp[j] || rev >= jp[j].rev) jp[j] = { jpnum: j, rev: rev, orgid: v(r, sj.head, 'ORGID'), district: v(r, sj.head, 'DISTRICT'), siteid: v(r, sj.head, 'SITEID'), status: String(v(r, sj.head, 'STATUS')).toUpperCase(), description: L.bersih(v(r, sj.head, 'DESCRIPTION')), persongroup: v(r, sj.head, 'PERSONGROUP'), jpduration: String(v(r, sj.head, 'JPDURATION')), tasks: [] };
    });
    var tasks = {};
    if (st) st.data.forEach(function (r) {
      var j = String(v(r, st.head, 'JPNUM')).trim(); if (!j || !jp[j]) return; var rev = Number(v(r, st.head, 'PLUSCREVNUM')) || 0; catat(j, rev);
      var k = String(v(r, st.head, 'JPTASK') || '10'), x = tasks[j] || (tasks[j] = {});
      if (!x[k] || rev >= x[k].rev) x[k] = { rev: rev, jptask: k, task_desc: L.bersih(v(r, st.head, 'DESCRIPTION')), ownergroup: v(r, st.head, 'OWNERGROUP'), longdesc: L.dariMaximo(v(r, st.head, 'DESCRIPTION_LONGDESCRIPTION')), taskduration: String(v(r, st.head, 'TASKDURATION')), labors: [] };
    });
    var lab = {};
    if (sl) sl.data.forEach(function (r) {
      var j = String(v(r, sl.head, 'JPNUM')).trim(); if (!j || !jp[j]) return; var rev = Number(v(r, sl.head, 'PLUSCREVNUM')) || 0; catat(j, rev);
      var k = String(v(r, sl.head, 'JPTASK') || '10'), x = lab[j] || (lab[j] = {}), y = x[k] || (x[k] = { rev: -1, l: [] });
      var l = { craft: v(r, sl.head, 'CRAFT'), skilllevel: v(r, sl.head, 'SKILLLEVEL'), quantity: String(v(r, sl.head, 'QUANTITY') || 2), laborhrs: String(v(r, sl.head, 'LABORHRS')) };
      if (rev > y.rev) { y.rev = rev; y.l = [l]; } else if (rev === y.rev) y.l.push(l);
    });
    Object.keys(jp).forEach(function (j) {
      var x = jp[j]; x.rev = maxRev[j]; if (x.status !== 'INACTIVE') x.status = 'ACTIVE';
      x.tasks = Object.keys(tasks[j] || {}).sort(function (a, b) { return a - b; }).map(function (k) { var t = tasks[j][k]; t.labors = ((lab[j] || {})[k] || { l: [] }).l; return t; });
    });
    IMP = { rows: Object.keys(jp).map(function (k) { return jp[k]; }), sheet: [sj.nama, st && st.nama, sl && sl.nama] };
    $('impHasil').innerHTML = impHtml();
  }).catch(gagal);
}
function impHtml() {
  var ada = IMP.rows.filter(function (r) { return G[r.jpnum]; }).length, tanpaTask = IMP.rows.filter(function (r) { return !r.tasks.length; }).length;
  return '<div class="info mb">Sheet terbaca: ' + esc(IMP.sheet.filter(String).join(' · ')) + '<br><b>' + IMP.rows.length + ' JP</b> · ' + ada + ' sudah ada (dilewati kecuali reset) · ' + tanpaTask + ' tanpa task</div>' +
    '<div class="scroll mb" style="max-height:260px"><table class="t"><tr><th>JPNUM</th><th>REV</th><th>STATUS</th><th>DESCRIPTION</th><th>Task</th><th>Labor</th></tr>' +
    IMP.rows.slice(0, 200).map(function (r) { return '<tr><td class="mono">' + esc(r.jpnum) + '</td><td>' + r.rev + '</td><td>' + r.status + '</td><td>' + esc(r.description) + '</td><td>' + r.tasks.length + '</td><td>' + r.tasks.reduce(function (s, t) { return s + t.labors.length; }, 0) + '</td></tr>'; }).join('') + '</table></div>' +
    '<button class="btn b2" onclick="jalankanImpor()">⬆ Impor ' + IMP.rows.length + ' JP</button>';
}
function jalankanImpor() {
  var reset = $('impReset').checked;
  if (reset && !confirm('RESET akan menghapus SEMUA JP, dasar, dan riwayat ekspor di aplikasi. Lanjut?')) return;
  var rows = IMP.rows, i = 0, masuk = 0, lewat = 0, n = 300;
  (function lagi() {
    var bag = rows.slice(i, i + n);
    if (!bag.length) { toast('Impor selesai: ' + masuk + ' JP masuk, ' + lewat + ' dilewati.'); IMP = null; muat(); return; }
    panggil('impor', { rows: bag, reset: reset && i === 0 }).then(function (r) { masuk += r.masuk; lewat += r.dilewati; i += n; lagi(); }).catch(gagal);
  })();
}
function bacaTabel(file) { return bacaFile(file).then(function (wb) { return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false }).slice(1); }); }
function imporFmea() {
  var fm = $('fmM').files[0], fr = $('fmR').files[0];
  if (!fm && !fr) { toast('Pilih file CSV.', true); return; }
  Promise.all([fm ? bacaTabel(fm) : null, fr ? bacaTabel(fr) : null]).then(function (x) {
    var master = x[0] && x[0].filter(function (r) { return r[2]; }).map(function (r) { return { unit: r[0], system: r[1], asset: r[2], desc: r[3], mpi: r[4] }; });
    var riwayat = null;
    if (x[1]) {
      var akhir = {};
      x[1].forEach(function (r) { var a = String(r[0] || '').trim(); if (!a) return; var js = String(r[1] || ''); for (var c = 3; c < r.length; c++) if (r[c] !== '') js += String(r[c]); akhir[a] = { rev: ((akhir[a] && akhir[a].rev) || 0) + 1, last: r[2] || '', json: js }; });
      riwayat = Object.keys(akhir).map(function (a) { return { asset: a, rev: String(akhir[a].rev), last: akhir[a].last, json: akhir[a].json }; });
    }
    return panggil('impor_fmea', { master: master, riwayat: riwayat });
  }).then(function (r) { toast('FMEA diimpor: ' + r.master + ' aset, ' + r.riwayat + ' riwayat.'); muat(); }).catch(gagal);
}

// =====================================================================
// MULAI
// =====================================================================
window.onload = function () {
  fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) {
    CFG = c;
    if (!c.login) {
      try { NAMA = localStorage.getItem('ms_nama') || ''; } catch (e) {}
      if (!NAMA) { NAMA = (prompt('Nama Anda (untuk catatan aktivitas):') || '').trim() || 'tanpa-nama'; try { localStorage.setItem('ms_nama', NAMA); } catch (e) {} }
      $('userNama').innerText = NAMA; tampil(); muat(); return;
    }
    $('lnkNama').classList.add('hidden'); $('lnkKeluar').classList.remove('hidden');
    try { SESI = JSON.parse(localStorage.getItem('ms2_sesi') || 'null'); } catch (e) { SESI = null; }
    if (!SESI) { tampilLogin(''); return; }
    $('userNama').innerText = SESI.email; tampil(); muat();
  }).catch(function () { $('isi').innerHTML = '<div class="err">Server tidak bisa dihubungi.</div>'; });
};
