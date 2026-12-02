// Uji browser menyeluruh (server-lokal :8787, DB e2e kosong, Google tiruan)
const { chromium } = require('playwright');
const TPL = require('./template.json');
const STUB = `window.XLSX = { utils: {
  book_new: () => ({ SheetNames: [], Sheets: {} }),
  aoa_to_sheet: (aoa) => { const ws = { __aoa: aoa }; aoa.forEach((r, i) => r.forEach((v, c) => { ws[String.fromCharCode(65 + c) + (i + 1)] = { t: typeof v === 'number' ? 'n' : 's', v }; })); return ws; },
  book_append_sheet: (wb, ws, n) => { wb.SheetNames.push(n); wb.Sheets[n] = ws; },
  sheet_to_json: (ws, o) => { o = o || {}; const a = ws.__aoa; if (o.header === 1) return a; return a.slice(1).map(r => { const x = {}; a[0].forEach((h, i) => x[h] = r[i] === undefined ? '' : r[i]); return x; }); } },
  writeFile: (wb, nama) => { (window.__files = window.__files || []).push({ nama, wb }); },
  read: () => window.__wbImpor };`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0; const cek = (ok, m) => { console.log((ok ? '  ✔ ' : '  ✘ ') + m); if (!ok) gagal++; };
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.addInitScript(() => { window.confirm = () => true; window.prompt = () => 'Penguji'; });
  await pg.route('**/xlsx.full.min.js', r => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  const tunggu = async () => { await pg.waitForFunction(() => document.getElementById('muat').classList.contains('hidden')); await sleep(250); };
  const teks = s => pg.innerText(s);
  const toast = () => pg.evaluate(() => document.getElementById('toast').innerText);
  const file = async (sel, wbJson) => { await pg.evaluate(s => { window.__wbImpor = s; }, wbJson); await pg.setInputFiles(sel, { name: 'x.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') }); await sleep(400); };
  const wbDari = o => { const s = {}; Object.keys(o).forEach(k => s[k] = { __aoa: o[k] }); return { SheetNames: Object.keys(o), Sheets: s }; };

  console.log('1. Impor baseline + referensi');
  await pg.goto('http://127.0.0.1:8787/?admin=1'); await tunggu();
  await pg.click('text=🛠 Impor Data'); await sleep(300);
  await file('input[type=file] >> nth=0', wbDari(TPL));
  const info = await teks('#impHasil'); cek(/231 JP/.test(info), 'pratinjau 231 JP: ' + info.split('\n')[0].slice(0, 120));
  await pg.click('#impHasil button'); await tunggu(); await sleep(800);
  cek(/231 JP masuk/.test(await toast()), await toast());
  await pg.click('text=📚 Referensi'); await sleep(300);
  await file('input[type=file]', wbDari({ code: TPL.code })); await tunggu(); await sleep(500);
  cek(/baris referensi diimpor/.test(await toast()), await toast());
  cek(/CRAFT/.test(await teks('#isi')) && /PERSONGROUP/.test(await teks('#isi')), 'tabel CRAFT & PERSONGROUP tampil');

  console.log('2. Dashboard');
  await pg.click('text=📊 Dashboard'); await sleep(300);
  const d = await teks('#isi'); cek(/total jp aktif\s*231/i.test(d), 'total JP aktif 231'); cek(/tanpa dasar\s*231/i.test(d), 'tanpa dasar 231');
  await pg.screenshot({ path: 'uji/01_dashboard.png' });

  console.log('3. Edit JP eksisting → DRAFT → ACTIVE');
  const JP = 'BSAI-TA-JP-PML-AEB-50-50';
  await pg.click('text=📋 Job Plan'); await sleep(300);
  await pg.fill('#fq', JP); await sleep(700);
  const revAwal = await pg.evaluate(j => G[j].aktif.rev, JP);
  await pg.click('button:has-text("✏ Edit")'); await tunggu(); await sleep(400);
  cek(await pg.evaluate(j => !!G[j].draft && G[j].draft.rev === G[j].aktif.rev + 1, JP), 'DRAFT rev+1 terbentuk (rev ' + revAwal + ' → ' + (revAwal + 1) + ')');
  const inDesc = pg.locator('tr.DRAFT input[data-k=description]');
  await inDesc.fill('PM PLTA ELECTRICAL LIGHTNING ARRESTER 150 KV - 84D (uji)'); await inDesc.press('Tab'); await sleep(900);
  const inDur = pg.locator('tr.DRAFT input[data-k=durasi]');
  await inDur.fill('1,5'); await inDur.press('Tab'); await sleep(900);
  cek(await pg.evaluate(j => { const r = G[j].draft; return r.jpduration == 1.5 && r.tasks[0].taskduration == 1.5 && r.tasks[0].labors[0].laborhrs == 1.5; }, JP), 'durasi 1,5 tersinkron JP/Task/Labor');
  cek(await pg.locator('tr.DRAFT td.ubah').count() >= 2, 'sel berubah disorot biru');
  await pg.screenshot({ path: 'uji/02_jobplan_draft.png' });
  await pg.click('text=👷 JP Labor'); await sleep(400);
  const q = pg.locator('tr.DRAFT input[data-k=quantity]');
  await q.fill('1'); await q.press('Tab'); await sleep(600);
  cek(/minimal 2/.test(await toast()), 'quantity 1 ditolak');
  await q.fill('3'); await q.press('Tab'); await sleep(900);
  cek(await pg.evaluate(j => G[j].draft.tasks[0].labors[0].quantity === 3, JP), 'quantity 3 tersimpan');
  cek((await pg.locator('tr.DRAFT input[data-k=durasi]').inputValue()) === '1.5', 'LABORHRS = 1.5 di tab Labor');
  await pg.screenshot({ path: 'uji/03_labor.png' });
  await pg.click('text=🧩 JP Task'); await sleep(400);
  const ld = pg.locator('tr.DRAFT textarea[data-k=longdesc]');
  cek(/C\. Langkah Pekerjaan/.test(await ld.inputValue()) && !/<br/.test(await ld.inputValue()), 'LONGDESCRIPTION tampil sebagai teks biasa');
  await ld.fill((await ld.inputValue()) + '\nTambahan langkah uji'); await ld.press('Tab'); await sleep(900);
  await pg.screenshot({ path: 'uji/04_task.png' });
  await pg.click('tr.DRAFT button:has-text("Jadikan ACTIVE")'); await tunggu(); await sleep(500);
  cek(await pg.evaluate((a) => { const g = G[a.j]; return g.aktif.rev === a.r + 1 && !g.draft && g.revs.some(x => x.status === 'REVISED' && x.rev === a.r); }, { j: JP, r: revAwal }), 'rev baru ACTIVE, rev lama REVISED');
  // edit lagi sebelum ekspor → rev tidak naik
  await pg.selectOption('select >> nth=0', 'ALL'); await sleep(300);
  await pg.click('button:has-text("✏ Edit")'); await tunggu(); await sleep(300);
  cek(await pg.evaluate((a) => G[a.j].draft.rev === a.r + 1 && G[a.j].aktif && G[a.j].aktif.rev === a.r, { j: JP, r: revAwal }), 'Edit sebelum ekspor: DRAFT tetap rev ' + (revAwal + 1) + ', rev ' + revAwal + ' kembali ACTIVE');
  await pg.click('tr.DRAFT button:has-text("Jadikan ACTIVE")'); await tunggu(); await sleep(400);

  console.log('4. Hapus DRAFT mengembalikan ACTIVE');
  const JP2 = 'BSAI-TA-JP-PML-BAA-50-40';
  await pg.fill('#fq', JP2); await sleep(700);
  await pg.click('button:has-text("✏ Edit")'); await tunggu(); await sleep(300);
  await pg.click('tr.DRAFT button:has-text("🗑")'); await tunggu(); await sleep(300);
  cek(await pg.evaluate(j => !G[j].draft && G[j].aktif.status === 'ACTIVE' && G[j].revs.length === 1, JP2), 'DRAFT dihapus, ACTIVE utuh');
  await pg.click('button[title="Nonaktifkan (INACTIVE)"]'); await tunggu(); await sleep(300);
  cek(await pg.evaluate(j => G[j].aktif.status === 'INACTIVE' && G[j].aktif.perlu_ekspor, JP2), 'nonaktifkan → INACTIVE, menunggu ekspor');

  console.log('5. JP baru: nomor → FDT → isi');
  await pg.click('text=📋 Job Plan'); await sleep(300); await pg.fill('#fq', ''); await sleep(500);
  await pg.click('button:has-text("＋ JP Baru")'); await tunggu(); await sleep(500);
  await pg.selectOption('.panel select >> nth=1', 'PMM');
  await pg.fill('.panel input[list=dlSis]', 'PAC'); await pg.press('.panel input[list=dlSis]', 'Tab'); await sleep(300);
  await pg.selectOption('.panel select >> nth=2', '05'); await sleep(300);
  const nomor = await teks('.jpbesar'); cek(/^BSAI-TA-JP-PMM-PAC-\d{2}-05$/.test(nomor), 'nomor JP: ' + nomor);
  await pg.screenshot({ path: 'uji/05_wz1.png' });
  await pg.click('button:has-text("Lanjut: pilih FDT")'); await tunggu(); await sleep(600);
  const fdtSeal = pg.locator('label.fdt:has-text("Inspeksi kebocoran seal") input');
  cek(await fdtSeal.count() === 2, 'FDT "Inspeksi kebocoran seal" muncul di 2 aset');
  await fdtSeal.nth(0).check(); await sleep(200); await fdtSeal.nth(1).check(); await sleep(200);
  await pg.locator('label.fdt:has-text("Ukur vibrasi") input').check(); await sleep(300);
  cek(/Satu JP = satu jenis pekerjaan/.test(await teks('.panel')), 'FDT berbeda ditolak');
  await pg.locator('label.fdt:has-text("Ukur vibrasi") input').uncheck(); await sleep(300);
  await pg.screenshot({ path: 'uji/06_wz2.png' });
  await pg.click('button:has-text("Lanjut: isi JP")'); await sleep(400);
  const vDesc = await pg.locator('.panel input >> nth=0').inputValue();
  cek(/^PM PLTA MEKANIK COOLING WATER PUMP A - 84D$/.test(vDesc), 'deskripsi usulan: ' + vDesc);
  cek((await pg.locator('.panel textarea').inputValue()).includes('C. Langkah Pekerjaan:'), 'langkah kerja usulan terisi');
  await pg.locator('.panel input >> nth=2').fill('0.5');
  await pg.screenshot({ path: 'uji/07_wz3.png' });
  await pg.click('button:has-text("Simpan sebagai DRAFT rev 0")'); await tunggu(); await sleep(500);
  cek(await pg.evaluate(j => G[j] && G[j].draft && G[j].draft.rev === 0 && G[j].dasar.length === 2 && G[j].draft.tasks[0].ownergroup === 'MECHA' && G[j].draft.tasks[0].labors[0].craft === 'MECH1', nomor), 'DRAFT rev 0 + 2 dasar + OWNERGROUP MECHA / CRAFT MECH1');
  await pg.click('tr.DRAFT button:has-text("Jadikan ACTIVE")'); await tunggu(); await sleep(400);
  cek(await pg.evaluate(j => G[j].aktif && G[j].aktif.status === 'ACTIVE' && G[j].dst === 'FMEA', nomor), 'JP baru ACTIVE, dasar FMEA');

  console.log('6. Tautkan JP eksisting ke FMEA');
  const JP3 = 'BTTG-TP-JP-PMM-PAC-50-40';
  await pg.fill('#fq', JP3); await sleep(700);
  cek(await pg.locator('text=Tanpa dasar').count() > 0, 'JP eksisting "Tanpa dasar"');
  await pg.click('a:has-text("Tanpa dasar")'); await sleep(300);
  await pg.click('button:has-text("Dasar non-FMEA")'); await sleep(300);
  await pg.fill('#nonAlasan', 'Manual book OEM pompa hal. 45'); await pg.click('button:has-text("Simpan") >> nth=0'); await tunggu(); await sleep(400);
  cek(await pg.evaluate(j => G[j].dst === 'NONFMEA', JP3), 'dasar non-FMEA tersimpan');

  console.log('6b. Tautkan FDT FMEA ke JP eksisting');
  const fmA = JSON.parse(JSON.stringify(require('../tools/fmea_contoh.json')));
  fmA.master.push(['BSAI', 'AEB', 'BSAI-TA-00-AEB10', 'LIGHTNING ARRESTER 150 KV', '']);
  fmA.riwayat.push(['BSAI-TA-00-AEB10', '1', '01-12-2026', [{ failure_mode: 'Isolasi rusak', failure_defense_task: 'Inspeksi visual arrester', fdt_type: 'PM', frequency: '3 Bulanan', pic: 'Har Listrik', man_hour: '2 x 0,5 jam' }, { failure_mode: 'Korosi', failure_defense_task: 'Bersihkan struktur', fdt_type: 'PM', frequency: 'Tahunan', pic: 'Sipil', man_hour: '1 jam' }]]);
  await fetch('http://127.0.0.1:8787/__fmea', { method: 'POST', body: JSON.stringify(fmA) }); await sleep(1000);
  await pg.evaluate(() => muat()); await tunggu();
  await pg.fill('#fq', JP); await sleep(700);
  await pg.click('a:has-text("Tanpa dasar")'); await sleep(300);
  await pg.click('button:has-text("Tautkan / ubah FDT")'); await tunggu(); await sleep(400);
  cek(/Inspeksi visual arrester[\s\S]*Bersihkan struktur/.test(await teks('.panel')), 'FDT bidang Listrik di atas FDT bidang lain');
  await pg.locator('label.fdt:has-text("Inspeksi visual arrester") input').check(); await sleep(300);
  await pg.screenshot({ path: 'uji/07b_tautkan.png' });
  await pg.click('button:has-text("Simpan tautan")'); await tunggu(); await sleep(400);
  cek(await pg.evaluate(j => G[j].dst === 'FMEA' && G[j].dasar[0].assetnum === 'BSAI-TA-00-AEB10', JP), 'JP eksisting tertaut ke FDT FMEA');
  await pg.click('button:has-text("✕ Tutup")'); await sleep(200);

  console.log('7. FMEA berubah → Perlu dicek → revisi');
  const fm2 = JSON.parse(JSON.stringify(fmA));
  fm2.riwayat.forEach(r => r[3].forEach(i => { if (i.failure_defense_task === 'Inspeksi kebocoran seal') i.man_hour = '2 x 1 jam'; }));
  await fetch('http://127.0.0.1:8787/__fmea', { method: 'POST', body: JSON.stringify(fm2) });
  await sleep(1200);
  await pg.evaluate(() => muat()); await tunggu(); await sleep(400);
  cek(await pg.evaluate(j => G[j].dst === 'CEK', nomor), 'JP baru jadi "Perlu dicek"');
  await pg.click('text=📊 Dashboard'); await sleep(300);
  cek(/perlu dicek\s*1/i.test(await teks('#isi')), 'KPI perlu dicek = 1');
  await pg.click('.kpi.o'); await sleep(400);
  await pg.click('a:has-text("Perlu dicek")'); await sleep(400);
  await pg.screenshot({ path: 'uji/08_perlu_dicek.png' });
  await pg.click('button:has-text("Revisi JP sesuai FMEA")'); await tunggu(); await sleep(800);
  cek(await pg.evaluate(j => { const g = G[j]; return g.draft && g.draft.rev === 0 && g.draft.jpduration == 1 && g.dst === 'FMEA'; }, nomor), 'JP rev 0 belum diekspor → dibuka lagi DRAFT rev 0, durasi 1 jam, dasar OK');
  await pg.click('tr.DRAFT button:has-text("Jadikan ACTIVE")'); await tunggu(); await sleep(400);

  console.log('8. Ekspor loader');
  await pg.click('text=📤 Ekspor Loader'); await tunggu(); await sleep(500);
  await pg.screenshot({ path: 'uji/09_ekspor.png' });
  const ek = await teks('#isi'); cek(/3 JP di sheet ACTIVE · 1 JP di sheet REVISED/.test(ek), ek.match(/\d+ JP di sheet ACTIVE[^\n]*/)[0]);
  await pg.click('button:has-text("Ekspor & tandai")'); await tunggu(); await sleep(600);
  const f = await pg.evaluate(() => window.__files[window.__files.length - 1]);
  cek(f.wb.SheetNames.join('|') === '1. Jobplan|2. JP Task|3. JP Labor|1. Jobplan REVISED|2. JP Task REVISED|3. JP Labor REVISED|Petunjuk', 'urutan sheet: ' + f.wb.SheetNames.join(', '));
  const a = n => f.wb.Sheets[n].__aoa;
  cek(a('1. Jobplan').length === 5 && a('2. JP Task').length === 4 && a('1. Jobplan REVISED').length === 3, 'baris: JP 3 (+INACTIVE), Task 2, REVISED 1');
  const rj = a('1. Jobplan').find(r => r[0] === JP), rr = a('1. Jobplan REVISED')[2];
  cek(rj && rj[4] === revAwal + 1 && rj[5] === 'ACTIVE' && rj[8] === '1.5', 'sheet ACTIVE: ' + JSON.stringify(rj));
  cek(rr[0] === JP && rr[4] === revAwal && rr[5] === 'REVISED' && rr[8] === '0.5', 'sheet REVISED: ' + JSON.stringify(rr));
  cek(a('1. Jobplan').some(r => r[0] === JP2 && r[5] === 'INACTIVE') && !a('2. JP Task').some(r => r[0] === JP2), 'INACTIVE hanya di 1. Jobplan');
  const tk = a('2. JP Task').find(r => r[0] === JP);
  cek(/<br\/>/.test(tk[9]) && /Tambahan langkah uji<br\/>/.test(tk[9]), 'LONGDESCRIPTION diekspor dengan <br/>');
  cek(f.wb.Sheets['2. JP Task']['F3'].f === 'D3', 'PLUSCJPREVNUM = rumus =D3');
  const lb = a('3. JP Labor').find(r => r[0] === JP); cek(lb[8] === 3 && lb[6] === '1.5', 'labor qty 3, laborhrs "1.5"');
  await sleep(300);
  cek(/0 JP di sheet ACTIVE/.test(await teks('#isi')) || /Tidak ada perubahan/.test(await teks('#isi')), 'setelah ekspor tidak ada yang menunggu');
  cek(/LOADER-/.test(await teks('#isi')), 'riwayat ekspor tercatat');

  console.log('9. Edit setelah ekspor → rev naik lagi; unduh per tab');
  await pg.click('text=📋 Job Plan'); await sleep(300);
  await pg.selectOption('select >> nth=0', 'AD'); await pg.fill('#fq', JP); await sleep(700);
  await pg.click('button:has-text("✏ Edit")'); await tunggu(); await sleep(300);
  cek(await pg.evaluate(a => G[a.j].draft.rev === a.r + 2, { j: JP, r: revAwal }), 'rev naik ke ' + (revAwal + 2));
  await pg.click('tr.DRAFT button:has-text("🗑")'); await tunggu();
  await pg.fill('#fq', ''); await sleep(600);
  for (const t of ['📋 Job Plan', '🧩 JP Task', '👷 JP Labor']) { await pg.click('text=' + t); await sleep(300); await pg.click('button:has-text("Unduh Excel")'); await sleep(300); }
  const fs3 = await pg.evaluate(() => window.__files.slice(-3).map(f => f.nama + ':' + f.wb.Sheets[f.wb.SheetNames[0]].__aoa.length));
  cek(fs3.length === 3 && fs3.every(x => +x.split(':')[1] > 200), 'unduh per tab: ' + fs3.join(', '));
  await pg.click('text=📊 Dashboard'); await sleep(300); await pg.click('button:has-text("Unduh Excel")'); await sleep(300);
  cek(await pg.evaluate(() => window.__files[window.__files.length - 1].wb.SheetNames.length === 5), 'unduh dashboard 5 sheet');
  await pg.screenshot({ path: 'uji/10_dashboard_akhir.png' });
  cek(!errs.length, 'tanpa error halaman ' + (errs.length ? JSON.stringify(errs) : ''));
  console.log(gagal ? '\n' + gagal + ' GAGAL' : '\nSEMUA LULUS');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
