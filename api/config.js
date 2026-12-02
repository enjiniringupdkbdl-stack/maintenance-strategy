// Memberi browser alamat Supabase + anon key (aman dibagikan; hanya untuk login) dan mode login
module.exports = (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({
    url: (function (v) { v = String(v || '').trim(); try { return new URL(v).origin; } catch (e) { return v.replace(/\/+$/, ''); } })(process.env.SUPABASE_URL),
    anon: process.env.SUPABASE_ANON_KEY || '',
    login: /^(ya|y|1|true)$/i.test(process.env.WAJIB_LOGIN || '')
  }));
};
