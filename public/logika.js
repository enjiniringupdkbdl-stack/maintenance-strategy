// =====================================================================
// Logika bersama (dipakai halaman dan server): nomor JP, interval,
// durasi, teks langkah kerja, sidik FDT.
// =====================================================================
(function (root) {
  var L = {};
  L.BIDANG = ['PML', 'PMM', 'PMIC', 'PMS'];
  L.JENIS = { TA: 'PLTA', TD: 'PLTD', TG: 'PLTG' };
  L.INTERVAL = { '01': 7, '02': 14, '03': 28, '04': 56, '05': 84, '06': 112, '07': 140, '08': 168, '09': 336, '10': 672, '11': 1008, '12': 1344, '13': 1680 };
  L.INTERVAL_LAMA = { '20': 7, '30': 14, '40': 28, '45': 56, '50': 84, '55': 91, '70': 168, '80': 336 };

  L.bersih = function (s) { return String(s == null ? '' : s).replace(/ /g, ' ').replace(/[ \t]+/g, ' ').trim(); };
  L.normFp = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  L.fp = function (asset, fm, fdt) {
    var s = String(asset || '').trim().toUpperCase() + '|' + L.normFp(fm) + '|' + L.normFp(fdt), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return 'F' + (h >>> 0).toString(36).toUpperCase();
  };

  /** Nomor aset FMEA: BSAI-TA-01-PAC10AP100 → {site, jenis, unit, kks, kks3} */
  L.aset = function (a) {
    var m = String(a || '').trim().toUpperCase().match(/^([A-Z]{4})-(T[A-Z])-(\d{1,2})-(.+)$/);
    if (!m) return null;
    return { site: m[1], jenis: m[2], unit: parseInt(m[3], 10), kks: m[4], kks3: (m[4].match(/^[A-Z]{3}/) || [''])[0] };
  };
  /** Nomor JP: BSAI-TA-JP-PMM-PAC-52-05 (juga pola lama tanpa -JP-) */
  L.jp = function (j) {
    var m = String(j || '').trim().toUpperCase().match(/^([A-Z]{4})-(T[A-Z])-(?:JP-)?(PML|PMM|PMIC|PMS)-([A-Z]{3,4})-(\d{2,3})-(\d{2})$/);
    return m ? { site: m[1], jenis: m[2], bidang: m[3], sistem: m[4], urut: m[5], kode: m[6] } : null;
  };
  /** Nomor urut berikutnya = urut terbesar di unit (site+jenis) + sistem yang sama, + 1 */
  L.urutBerikut = function (daftarJp, site, jenis, sistem) {
    var max = 0, dipakai = [];
    (daftarJp || []).forEach(function (j) {
      var p = L.jp(j);
      if (p && p.site === site && p.jenis === jenis && p.sistem === sistem) { var n = parseInt(p.urut, 10); if (n > max) max = n; dipakai.push(j); }
    });
    var n = max + 1;
    return { urut: n < 10 ? '0' + n : String(n), terakhir: max, dipakai: dipakai };
  };
  L.susunJp = function (site, jenis, bidang, sistem, urut, kode) { return [site, jenis, 'JP', bidang, sistem, urut, kode].join('-'); };

  L.frekHari = function (teks) {
    var t = String(teks == null ? '' : teks).toLowerCase().replace(/ /g, ' ').trim(), m;
    if (!t) return null;
    if (/^\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t));
    if ((m = t.match(/(\d+)\s*(?:d\b|hari)/))) return parseInt(m[1], 10);
    if ((m = t.match(/(\d+)\s*(?:w\b|minggu|mgg)/))) return parseInt(m[1], 10) * 7;
    if ((m = t.match(/(\d+)\s*(?:bulan|bln)/))) return parseInt(m[1], 10) * 28;
    if ((m = t.match(/(\d+)\s*(?:tahun|thn)/))) return parseInt(m[1], 10) * 336;
    if (/dua\s*minggu/.test(t)) return 14;
    if (/triwulan|kuartal|quarter/.test(t)) return 84;
    if (/semester|setengah\s*tahun/.test(t)) return 168;
    if (/harian|daily|setiap hari/.test(t)) return 1;
    if (/mingguan|weekly|seminggu/.test(t)) return 7;
    if (/bulanan|monthly|sebulan/.test(t)) return 28;
    if (/tahunan|yearly|annual|setahun/.test(t)) return 336;
    return null;
  };
  L.kodeInterval = function (hari) { for (var k in L.INTERVAL) if (L.INTERVAL[k] === hari) return k; return ''; };

  L.durasi = function (s) {
    s = String(s == null ? '' : s).toLowerCase().replace(/,/g, '.').trim();
    var m = s.match(/(\d+):(\d{2})/);
    if (m) return Math.round((parseInt(m[1], 10) + parseInt(m[2], 10) / 60) * 100) / 100;
    var j = s.match(/(\d+(?:\.\d+)?)\s*(?:jam|j\b|h\b|hour|hr)/), mn = s.match(/(\d+(?:\.\d+)?)\s*(?:menit|mnt|min|m\b)/);
    if (j || mn) return Math.round(((j ? parseFloat(j[1]) : 0) + (mn ? parseFloat(mn[1]) / 60 : 0)) * 100) / 100;
    m = s.match(/^(\d+(?:\.\d+)?)/);
    return m ? Math.round(parseFloat(m[1]) * 100) / 100 : null;
  };
  /** man hour FMEA: "2 x 1 jam" → {qty:2, jam:1} */
  L.manHour = function (v) {
    if (v === null || v === undefined || v === '') return { qty: null, jam: null };
    if (typeof v === 'number') return { qty: null, jam: Math.round(v * 100) / 100 };
    var s = String(v).toLowerCase().replace(/,/g, '.').trim(), qty = null;
    var m = s.match(/^(\d+)\s*(?:org|orang|or|personil|person|mp|man)?\s*[x×*]\s*(.+)$/);
    if (m) { qty = parseInt(m[1], 10); s = m[2]; }
    return { qty: qty, jam: L.durasi(s) };
  };
  /** angka jam untuk loader: bulat → angka, pecahan → teks '0.5' */
  L.jamLoader = function (v) {
    if (v === null || v === undefined || v === '') return '';
    var n = Math.round(Number(v) * 100) / 100;
    if (isNaN(n)) return '';
    return n % 1 === 0 ? n : String(n);
  };

  /** teks biasa → format LONGDESCRIPTION Maximo (<br/>) */
  L.keMaximo = function (teks) {
    var baris = String(teks || '').replace(/\r/g, '').split('\n').map(L.bersih), out = [], kosong = false;
    baris.forEach(function (b) {
      if (!b) { if (out.length && !kosong) { out.push('<br/>'); kosong = true; } return; }
      out.push(b.replace(/<br\s*\/?>/gi, '') + '<br/>'); kosong = false;
    });
    while (out.length && out[out.length - 1] === '<br/>') out.pop();
    return out.join('\n');
  };
  /** LONGDESCRIPTION Maximo → teks biasa */
  L.dariMaximo = function (s) {
    var t = String(s || '').replace(/\r/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/ /g, ' ');
    var out = [];
    t.split('\n').map(function (b) { return b.trim(); }).forEach(function (b) {
      if (!b) return;
      if (/^[A-H]\.\s/.test(b) && out.length) out.push('');
      out.push(b);
    });
    return out.join('\n');
  };
  L.pecahLangkah = function (teks) {
    return String(teks || '').replace(/\r/g, '').replace(/\s+(?=[A-H]\.\s+[A-Z])/g, '\n').replace(/\s+(?=\d{1,2}\.\s)/g, '\n')
      .split('\n').map(L.bersih).filter(String);
  };
  /** langkah kerja (bagian C) dari job instruction satu FDT */
  L.langkahJi = function (it) {
    var ji = String(it.ji || ''), idx = ji.search(/C\.\s*Langkah/i);
    if (idx >= 0) return L.pecahLangkah(ji.slice(idx).replace(/^C\.\s*Langkah\s*(?:Pekerjaan|Kerja)?\s*:?/i, '').split(/\s(?=[D-H]\.\s+[A-Z])/)[0]);
    return ji ? L.pecahLangkah(ji) : [it.fdt];
  };
  /** kelompokkan FDT terpilih per nama FDT (FDT sama di beberapa aset = satu kelompok) */
  L.kelompokFdt = function (items) {
    var g = [], idx = {};
    (Array.isArray(items) ? items : [items]).forEach(function (it) {
      if (!it) return;
      var k = L.normFp(it.fdt);
      if (idx[k] === undefined) { idx[k] = g.length; g.push({ fdt: it.fdt, items: [] }); }
      g[idx[k]].items.push(it);
    });
    return g;
  };
  /** LONGDESCRIPTION usulan: A/B/D dari template, C dari job instruction tiap FDT (satu atau beberapa FDT) */
  L.langkahDariFdt = function (items, template) {
    template = template || {};
    var g = L.kelompokFdt(items), post = [], c = [];
    function nomori(l) {
      return (Array.isArray(l) ? l : String(l || '').split('\n')).map(L.bersih).filter(String)
        .map(function (s, i) { return (i + 1) + '. ' + s.replace(/^\d{1,2}\.\s*/, ''); }).join('\n');
    }
    g.forEach(function (x, i) {
      var it = x.items[0];
      if (g.length === 1) c.push(nomori(L.langkahJi(it)));
      else {
        var aset = x.items.map(function (y) { return y.asset; }).filter(String);
        c.push((i ? '\n' : '') + 'C.' + (i + 1) + ' ' + L.bersih(x.fdt) + (aset.length ? ' (' + aset.join(', ') + ')' : '') + ':');
        c.push(nomori(L.langkahJi(it)));
      }
      x.items.forEach(function (y) { var p = L.bersih(y.pmt); if (p && post.indexOf(p) < 0) post.push(p); });
    });
    post = post.concat(String(template['D. Post Maintenance'] || '').split('\n'));
    return ['A. Safety Induction:', nomori(template['A. Safety Induction']), '', 'B. Prasyarat:', nomori(template['B. Prasyarat']), '',
            'C. Langkah Pekerjaan:', c.join('\n'), '', 'D. Post Maintenance:', nomori(post)].join('\n');
  };
  /** durasi & jumlah orang usulan: jam dijumlah per FDT berbeda, orang = terbanyak */
  L.usulanDurasi = function (items) {
    var jam = 0, adaJam = false, qty = null;
    L.kelompokFdt(items).forEach(function (x) {
      var m = L.manHour(x.items[0].mh);
      if (m.jam) { jam += m.jam; adaJam = true; }
      if (m.qty && (qty === null || m.qty > qty)) qty = m.qty;
    });
    return { jam: adaJam ? Math.round(jam * 100) / 100 : null, qty: qty };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = L; else root.LOGIKA = L;
})(this);
