-- Otomatik testlerin verisi (Claude ile birlikte yazıldı)
-- Yalnızca adı _test ile biten boş bir veritabanında çalıştırılır (bkz. test/api.test.js).
-- Her olay bir kuralı sınamak için seçildi; hepsi uydurmadır.
BEGIN;

INSERT INTO public.users
  (username, password_hash, role, name, email, email_verified, is_verified, is_active, two_factor_enabled)
VALUES
  ('test_user', crypt('Test.Parola1', gen_salt('bf', 4)), 'user', 'Te', 'test_user@example.com', true, true, true, false);

INSERT INTO public.event_type
  (event_type_name, event_type_name_translations, active, "public_", created_by_name, created_by_role_name)
VALUES
  ('Herkese açık tür', 'Public type',  true, true,  'test', 'supervisor'),
  ('Gizli tür',        'Private type', true, false, 'test', 'supervisor');

INSERT INTO public.event
  (latitude, longitude, geom, event_type, description, created_by_name, created_by_role_name, created_by_id, active)
SELECT o.lat, o.lng, ST_SetSRID(ST_MakePoint(o.lng, o.lat), 4326),
       t.event_type_id, o.aciklama, u.username, u.role, u.id, o.aktif
FROM (VALUES
  (39.8686, 32.7347, 'Herkese açık tür', 'beytepe',       true),
  (39.9208, 32.8541, 'Herkese açık tür', 'kizilay',       true),
  (45.4642,  9.1900, 'Herkese açık tür', 'milano',        true),
  (39.8690, 32.7350, 'Gizli tür',        'beytepe-gizli', true),
  (39.8680, 32.7340, 'Herkese açık tür', 'beytepe-pasif', false)
) AS o(lat, lng, tur, aciklama, aktif)
JOIN public.event_type t ON t.event_type_name = o.tur
JOIN public.users u      ON u.username = 'test_user';

COMMIT;
