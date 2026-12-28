-- Claude ile birlikte yazıldı. Yalnızca 'jmeter_test' işaretli kayıtları siler.
\encoding UTF8
\set ON_ERROR_STOP on
BEGIN;
DELETE FROM public.event      WHERE created_by_name = 'jmeter_test';
DELETE FROM public.event_type WHERE created_by_name = 'jmeter_test';
COMMIT;
