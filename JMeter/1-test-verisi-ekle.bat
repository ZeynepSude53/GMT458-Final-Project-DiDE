@echo off
rem Claude ile birlikte yazildi. 10.000 test olayini dide_db'ye ekler.
chcp 65001 >nul
set "PSQL=C:\Program Files\PostgreSQL\14\bin\psql.exe"
echo postgres sifresi sorulacak (yazarken gorunmez, normaldir).
"%PSQL%" -h 127.0.0.1 -U postgres -d dide_db -P pager=off -f "%~dp001_test_olaylari_ekle.sql"
if errorlevel 1 (echo HATA: veri eklenmedi. Yukaridaki mesaji Claude'a gonder.) else (echo TAMAM.)
pause
