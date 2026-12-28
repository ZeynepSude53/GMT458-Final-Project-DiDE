-- DiDe deneme verisi (Claude ile birlikte yazıldı)
-- docker-compose.demo.yml, veritabanı ilk kez oluşurken bu dosyayı bir kez çalıştırır.
-- Hesaplar ve olaylar uydurmadır. Şifreler herkese açıktır: yalnızca yerel denemede kullanın.
\encoding UTF8
\set ON_ERROR_STOP on
BEGIN;

-- Şifre her iki hesapta: DideDemo.2026   (veritabanına yalnızca bcrypt özeti yazılır)
-- Supervisor hesabında 2FA bilerek kapalı: test eden kişi Authenticator kurmak zorunda kalmasın.
INSERT INTO public.users
  (username, password_hash, role, name, email, email_verified, is_verified, is_active, two_factor_enabled)
VALUES
  ('demo_user',       crypt('DideDemo.2026', gen_salt('bf', 10)), 'user',       'Demo User',       'demo_user@example.com',       true, true, true, false),
  ('demo_supervisor', crypt('DideDemo.2026', gen_salt('bf', 10)), 'supervisor', 'Demo Supervisor', 'demo_supervisor@example.com', true, true, true, false);

-- public_ = true: giriş yapmamış ziyaretçi de bu türdeki olayları haritada görür.
INSERT INTO public.event_type
  (event_type_name, event_type_name_translations, active, "public_", created_by_name, created_by_role_name)
VALUES
  ('Yol hasarı',         'Road damage',        true, true, 'demo_supervisor', 'supervisor'),
  ('Aydınlatma arızası', 'Street light fault', true, true, 'demo_supervisor', 'supervisor'),
  ('Çevre kirliliği',    'Pollution',          true, true, 'demo_supervisor', 'supervisor');

INSERT INTO public.event
  (latitude, longitude, geom, event_type, description, created_by_name, created_by_role_name, created_by_id, active)
SELECT o.lat, o.lng,
       ST_SetSRID(ST_MakePoint(o.lng, o.lat), 4326),   -- sıra: önce boylam (x), sonra enlem (y)
       t.event_type_id, o.aciklama, u.username, u.role, u.id, true
FROM (VALUES
  (39.8686, 32.7347, 'Yol hasarı',         'Örnek olay: yolda çukur var.'),
  (39.8712, 32.7391, 'Aydınlatma arızası', 'Örnek olay: sokak lambası yanmıyor.'),
  (39.8655, 32.7302, 'Çevre kirliliği',    'Örnek olay: çöp kutusu taşmış.'),
  (39.9208, 32.8541, 'Yol hasarı',         'Örnek olay: kaldırım taşı kırık.'),
  (39.9334, 32.8597, 'Aydınlatma arızası', 'Örnek olay: parkta iki lamba yanmıyor.'),
  (39.9075, 32.7765, 'Çevre kirliliği',    'Örnek olay: boş arsada moloz var.')
) AS o(lat, lng, tur, aciklama)
JOIN public.event_type t ON t.event_type_name = o.tur
JOIN public.users u      ON u.username = 'demo_user';

COMMIT;
