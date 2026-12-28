/* Render'da DiDe'yi başlatır (Claude ile birlikte yazıldı)

   1) Render'ın verdiği değerlerden DiDe'nin beklediği ayarları hazırlar.
   2) Veritabanı boşsa tabloları ve olay türlerini oluşturur.
   3) İki hesabın şifresini Render panelindeki değerlerle eşitler.
   4) Uygulamayı (index.js) başlatır.
   Her açılışta çalışır; var olan olaylara ve diğer hesaplara dokunmaz. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const STRONG_PASSWORD = /^(?=.*[a-z])(?=.*[A-Z])(?=.*[^\w\s]).{8,}$/; // index.js'teki kuralın aynısı

const EVENT_TYPES = [
  ['Yol hasarı', 'Road damage'],
  ['Aydınlatma arızası', 'Street light fault'],
  ['Çevre kirliliği', 'Pollution'],
];

function required(name) {
  const value = (process.env[name] || '').trim();
  if (!value) throw new Error(`${name} boş. Render panelinde Environment bölümünden girin.`);
  return value;
}

function prepareEnv() {
  // Neon'un "-pooler" adresi, uygulamanın kullandığı LISTEN komutunu desteklemez.
  process.env.DATABASE_URL = required('DATABASE_URL').replace('-pooler.', '.');

  // Aynı gizli değerden, kullanım amacına göre iki ayrı anahtar türetilir.
  const secret = required('APP_SECRET');
  const derive = (purpose) => crypto.createHmac('sha256', secret).update(purpose).digest('hex');
  process.env.JWT_SECRET ||= derive('jwt');
  process.env.EMAIL_ENCRYPTION_KEY ||= derive('email');

  // Sitenin https://....onrender.com adresini Render verir.
  process.env.CORS_ORIGIN ||= required('RENDER_EXTERNAL_URL');
}

async function syncAccount(db, { username, role, name, passwordVar }) {
  const password = required(passwordVar);
  if (!STRONG_PASSWORD.test(password)) {
    throw new Error(`${passwordVar}: en az 8 karakter, bir küçük harf, bir büyük harf ve bir sembol içermeli.`);
  }
  // Uygulamanın veritabanı tetikleyicisi şifre kuralını bu ayardan okuyarak denetler.
  await db.query(`SELECT set_config('app.password_plain', $1, true)`, [password]);
  const { rows } = await db.query(
    'SELECT id, password_hash = crypt($2, password_hash) AS same FROM users WHERE username = $1', [username, password]);
  if (!rows.length) {
    await db.query(
      `INSERT INTO users (username, password_hash, role, name, email, email_verified, is_verified, is_active)
       VALUES ($1, crypt($2, gen_salt('bf', 10)), $3, $4, $5, true, true, true)`,
      [username, password, role, name, `${username}@example.com`]);
    console.log(`[KURULUM] ${username} hesabı oluşturuldu`);
  } else if (!rows[0].same) {
    await db.query(`UPDATE users SET password_hash = crypt($2, gen_salt('bf', 10)) WHERE id = $1`, [rows[0].id, password]);
    console.log(`[KURULUM] ${username} şifresi güncellendi`);
  }
}

async function setupDatabase() {
  const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 30000 });
  await db.connect();
  try {
    await db.query('BEGIN'); // yarıda kalırsa hiçbir şey yazılmamış olur
    const { rows } = await db.query(`SELECT to_regclass('public.users') IS NULL AS empty`);
    if (rows[0].empty) {
      await db.query(fs.readFileSync(path.join(ROOT, 'docs/initial_setup/1_database_tables.sql'), 'utf8'));
      for (const [tr, en] of EVENT_TYPES) {
        await db.query(
          `INSERT INTO event_type (event_type_name, event_type_name_translations, active, "public_", created_by_name, created_by_role_name)
           VALUES ($1, $2, true, true, 'supervisor', 'supervisor')`, [tr, en]);
      }
      console.log('[KURULUM] Tablolar ve olay türleri oluşturuldu');
    }
    await syncAccount(db, { username: 'supervisor', role: 'supervisor', name: 'Supervisor', passwordVar: 'SUPERVISOR_PASSWORD' });
    await syncAccount(db, { username: 'test_user', role: 'user', name: 'Test User', passwordVar: 'TEST_USER_PASSWORD' });
    await db.query('COMMIT');
  } finally {
    await db.end();
  }
}

(async () => {
  prepareEnv();
  await setupDatabase();
  require('../index.js');
})().catch((e) => {
  console.error('[KURULUM] Başlatılamadı:', e.message);
  process.exit(1);
});
