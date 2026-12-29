/* Yüklenen dosyaların veritabanı yedeği (Claude ile birlikte yazıldı)

   DiDe fotoğraf ve videoları sunucunun diskine (public/uploads) yazar. Render'ın ücretsiz
   planında disk kalıcı değildir: site uyuyunca ya da yeniden yayınlanınca dosyalar silinir.
   UPLOADS_IN_DB=true iken her dosyanın bir kopyası PostgreSQL'e de yazılır ve
   diskte bulunmayan dosya istendiğinde oradan geri getirilir.
   Ayar kapalıyken (varsayılan) bu dosyadaki fonksiyonlar hiçbir şey yapmaz. */
const fs = require('fs');
const path = require('path');

module.exports = function createUploadBackup(pool, uploadDir) {
  const enabled = String(process.env.UPLOADS_IN_DB || '').trim().toLowerCase() === 'true';

  let tableReady = null;
  function ensureTable() {
    tableReady ||= pool.query(
      `CREATE TABLE IF NOT EXISTS public.uploaded_file (
         name       text PRIMARY KEY,
         data       bytea NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now()
       )`
    ).catch((e) => { tableReady = null; throw e; });
    return tableReady;
  }

  const toNames = (urls) => [...new Set(urls.map((u) => path.basename(String(u || ''))).filter(Boolean))];

  // urls: ['/uploads/<ad>', ...]
  async function save(urls) {
    if (!enabled) return;
    await ensureTable();
    for (const name of toNames(urls)) {
      const data = await fs.promises.readFile(path.join(uploadDir, name));
      await pool.query('INSERT INTO public.uploaded_file (name, data) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', [name, data]);
    }
  }

  async function restore(urls) {
    if (!enabled) return;
    const missing = toNames(urls).filter((name) => !fs.existsSync(path.join(uploadDir, name)));
    if (!missing.length) return;
    await ensureTable();
    for (const name of missing) {
      const { rows } = await pool.query('SELECT data FROM public.uploaded_file WHERE name = $1', [name]);
      if (!rows.length) continue;
      // Önce geçici ada yaz: aynı anda gelen başka bir istek yarım dosya okumasın.
      const tmp = path.join(uploadDir, `.${name}.${process.pid}.${Math.random().toString(36).slice(2)}`);
      await fs.promises.writeFile(tmp, rows[0].data);
      await fs.promises.rename(tmp, path.join(uploadDir, name));
    }
  }

  // Olay satırlarındaki photo_urls / video_urls (JSON metni) dosyalarını geri getirir.
  function restoreForEvents(rows) {
    if (!enabled) return Promise.resolve();
    const parse = (v) => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
    return restore(rows.flatMap((r) => [...parse(r.photo_urls), ...parse(r.video_urls)]));
  }

  return { save, restore, restoreForEvents };
};
