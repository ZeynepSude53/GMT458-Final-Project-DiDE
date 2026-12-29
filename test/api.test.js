/* DiDe API testleri (Claude ile birlikte yazıldı)

   Gerçek uygulamayı gerçek bir PostGIS veritabanıyla başlatır ve HTTP istekleriyle sınar.
   Çalıştırma: PGUSER, PGPASSWORD ve PGDATABASE verilip "npm test".
   GitHub'daki kullanım: .github/workflows/ci.yml

   Testler veritabanına tablo ve veri yazar. Asıl veritabanı bozulmasın diye
   PGDATABASE'in adı _test ile bitmiyorsa hiçbir şey yapmadan durur. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const PORT = process.env.TEST_PORT || '3999';
const BASE = `http://127.0.0.1:${PORT}`;
const BEYTEPE = '32.70,39.85,32.76,39.89'; // batı,güney,doğu,kuzey

let db;
let app;
let appLog = '';

before(async () => {
  assert.match(process.env.PGDATABASE || '', /_test$/, 'PGDATABASE adı _test ile bitmeli');

  db = new Client(); // bağlantı bilgisini PG* ortam değişkenlerinden alır
  await db.connect();
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  for (const file of ['docs/initial_setup/1_database_tables.sql', 'test/test_verisi.sql']) {
    await db.query(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  }

  app = spawn(process.execPath, ['index.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT,
      DATABASE_URL: '', // .env'de tanımlıysa bile asıl veritabanına bağlanma
      CORS_ORIGIN: BASE,
      JWT_SECRET: crypto.randomBytes(32).toString('hex'),
      EMAIL_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      CASE_STUDY: 'Hacettepe', // Ankara il sınırı
      AGGREGATION_LAYER: '',
      Display_Attribute: '',
      EVENT_SUBMIT_INTERVAL_HOURS: '',
      SMTP_HOST: '',
      restrictGNSS: 'False',
      OPEN_DATA: 'False',
      OSRM_AUTOSTART: 'false',
      EVENT_TYPE_VALIDITY_UNITS: 'seconds',
      UPLOADS_IN_DB: 'true',
    },
  });
  app.stdout.on('data', (d) => { appLog += d; });
  app.stderr.on('data', (d) => { appLog += d; });

  // Uygulama hazır olana kadar en fazla 30 saniye bekle. /health veritabanını,
  // /api/boundary ise açılışta ayrıca yüklenen Ankara sınırını haber verir.
  for (let i = 0; i < 60; i++) {
    if (app.exitCode !== null) break;
    try {
      const health = await fetch(`${BASE}/health`);
      const boundary = await fetch(`${BASE}/api/boundary`).then((r) => r.json());
      if (health.ok && boundary.enabled) return;
    } catch { /* sunucu henüz dinlemiyor */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Uygulama başlamadı. Çıktısı:\n${appLog}`);
});

after(async () => {
  if (app && app.exitCode === null) {
    const closed = new Promise((r) => app.once('exit', r));
    app.kill();
    await closed;
  }
  if (db) await db.end();
});

async function getEvents(query = '', token) {
  const res = await fetch(`${BASE}/api/events_all${query}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  assert.equal(res.status, 200);
  return res.json();
}

const names = (events) => events.map((e) => e.description).sort();

function post(url, body, token) {
  return fetch(BASE + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
}

async function login() {
  const res = await post('/api/auth/login', { usernameOrEmail: 'test_user', password: 'Test.Parola1' });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}

test('bbox yoksa bütün herkese açık ve aktif olaylar gelir', async () => {
  assert.deepEqual(names(await getEvents()), ['beytepe', 'kizilay', 'milano']);
});

test('bbox varsa yalnızca kutunun içindeki olaylar gelir', async () => {
  assert.deepEqual(names(await getEvents(`?bbox=${BEYTEPE}`)), ['beytepe']);
});

test('bbox içinde olay yoksa boş liste gelir', async () => {
  assert.deepEqual(await getEvents('?bbox=0,0,1,1'), ['bilerek hatalı']);
});

test('geçersiz bbox 400 döndürür', async (t) => {
  const invalid = {
    'boş': '',
    'eksik sayı': '32,39,33',
    'fazla sayı': '32,39,33,40,41',
    'boş parça': '32,,33,40',
    'sayı değil': 'a,b,c,d',
    'batı doğudan büyük': '33,39,32,40',
    'güney kuzeyden büyük': '32,40,33,39',
    'enlem sınır dışı': '32,39,33,91',
    'SQL denemesi': '32,39,33,40);DROP TABLE event;--',
  };
  for (const [name, bbox] of Object.entries(invalid)) {
    await t.test(name, async () => {
      const res = await fetch(`${BASE}/api/events_all?bbox=${encodeURIComponent(bbox)}`);
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error, 'invalid_bbox');
    });
  }
});

test('ziyaretçi, olayı kimin eklediğini göremez', async () => {
  for (const event of await getEvents()) {
    assert.equal(event.created_by_username, null);
    assert.equal(event.created_by_id, null);
  }
});

test('yanlış şifreyle giriş reddedilir', async () => {
  const res = await post('/api/auth/login', { usernameOrEmail: 'test_user', password: 'yanlis' });
  assert.equal(res.status, 401);
});

test('giriş yapan kullanıcı, kutunun içindeki gizli türü de görür', async () => {
  const token = await login();
  assert.deepEqual(names(await getEvents(`?bbox=${BEYTEPE}`, token)), ['beytepe', 'beytepe-gizli']);
});

test('giriş yapmadan olay eklenemez', async () => {
  const res = await post('/api/submit_olay', { latitude: 39.95, longitude: 32.6 });
  assert.equal(res.status, 401);
});

test('Ankara sınırının dışına olay eklenemez', async () => {
  const res = await post('/api/submit_olay', { latitude: 45.46, longitude: 9.19 }, await login());
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'outside_boundary');
});

test('eklenen olay doğru geometriyle kaydedilir ve bbox ile bulunur', async (t) => {
  const res = await post('/api/submit_olay', {
    event_type: 'Herkese açık tür', description: 'yeni', latitude: 39.95, longitude: 32.6,
  }, await login());
  assert.equal(res.status, 200);
  const { event_id: id } = await res.json();
  t.after(() => db.query('DELETE FROM event WHERE event_id = $1', [id]));

  // X boylam, Y enlemdir; ikisi karışırsa nokta haritada bambaşka bir yere düşer.
  const { rows } = await db.query(
    'SELECT ST_X(geom) AS x, ST_Y(geom) AS y, ST_SRID(geom) AS srid FROM event WHERE event_id = $1', [id]);
  assert.deepEqual(rows, [{ x: 32.6, y: 39.95, srid: 4326 }]);
  assert.deepEqual(names(await getEvents('?bbox=32.59,39.94,32.61,39.96')), ['yeni']);
});

test('sunucunun diskinden silinen fotoğraf veritabanından geri gelir', async (t) => {
  const photo = Buffer.from('deneme fotoğrafı');
  const form = new FormData();
  form.append('files', new Blob([photo], { type: 'image/jpeg' }), 'deneme.jpg');
  const res = await fetch(`${BASE}/api/upload/photo`, {
    method: 'POST', headers: { Authorization: `Bearer ${await login()}` }, body: form,
  });
  assert.equal(res.status, 200);
  const { url } = await res.json();
  const file = path.join(ROOT, 'public', url);
  t.after(() => fs.rmSync(file, { force: true }));

  fs.rmSync(file); // Render'daki yeniden başlatmanın yaptığı şey
  const again = await fetch(BASE + url);
  assert.equal(again.status, 200);
  assert.deepEqual(Buffer.from(await again.arrayBuffer()), photo);
});
