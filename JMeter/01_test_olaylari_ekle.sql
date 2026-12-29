-- Claude ile birlikte yazıldı (GMT458, performans ölçümü).
-- Amaç: "önce" ve "sonra" ölçümlerinde aynı veriyle çalışmak için 10.000 test olayı.
-- Tüm test kayıtları created_by_name = 'jmeter_test' ile işaretlidir; gerçek olaylara dokunmaz.
-- Yeniden çalıştırılabilir: önce eski test kayıtlarını siler, sonra yeniden ekler.
\encoding UTF8
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM public.event      WHERE created_by_name = 'jmeter_test';
DELETE FROM public.event_type WHERE created_by_name = 'jmeter_test';

-- public_ = true: giriş yapmamış ziyaretçi de görür, böylece test için şifre gerekmez.
INSERT INTO public.event_type (event_type_name, event_type_name_translations, active, "public_", created_by_name)
VALUES ('JMeter Test', 'JMeter Test', true, true, 'jmeter_test');

-- Sabit tohum (seed): aynı bilgisayarda her çalıştırmada aynı noktalar üretilir.
SELECT setseed(0.458);

INSERT INTO public.event (latitude, longitude, geom, event_type, description, created_by_name, active)
SELECT lat, lng,
       ST_SetSRID(ST_MakePoint(lng, lat), 4326),   -- sıra: önce boylam (x), sonra enlem (y)
       (SELECT event_type_id FROM public.event_type WHERE created_by_name = 'jmeter_test'),
       bolge || ' test olayı ' || i || ': yük testi için üretilmiş örnek açıklama metni.',
       'jmeter_test', true
FROM (
  SELECT i, bolge,
         min_lat + r1 * (max_lat - min_lat) AS lat,
         min_lng + r2 * (max_lng - min_lng) AS lng
  FROM (SELECT i, random() AS r1, random() AS r2 FROM generate_series(1, 10000) AS i) n
  JOIN (VALUES
    -- bölge,     ilk,  son,  güney, kuzey, batı,  doğu
    ('İstanbul',     1,  3500, 40.90, 41.20, 28.70, 29.30),
    ('Ankara',    3501,  5500, 39.80, 40.05, 32.60, 33.00),
    ('İzmir',     5501,  7000, 38.30, 38.55, 26.95, 27.30),
    ('Diğer',     7001, 10000, 36.50, 41.50, 27.00, 44.00)
  ) AS b(bolge, ilk, son, min_lat, max_lat, min_lng, max_lng)
    ON i BETWEEN ilk AND son
  ORDER BY i
) p
ORDER BY i;

COMMIT;
ANALYZE public.event;

SELECT split_part(description, ' ', 1) AS bolge, count(*) AS olay
FROM public.event WHERE created_by_name = 'jmeter_test' GROUP BY 1 ORDER BY 2 DESC;
SELECT count(*) AS tum_aktif_olaylar FROM public.event WHERE COALESCE(active, true);
