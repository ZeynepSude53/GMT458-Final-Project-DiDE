@echo off
rem Claude ile birlikte yazildi. "Sonra" olcumu: haritanin Ankara icin gonderdigi bbox (gorunen alan + her kenarda yuzde 25 pay).
setlocal
set "AD=sonra_gzip"
rem 1280x800 ekran, zoom 11, merkez 39.93 / 32.80. Pay olmadan gorunen alan: 32.3602,39.7188,33.2391,40.1400
set "BBOX=32.1405,39.6135,33.4589,40.2453"
set "JM="
for %%D in ("%~dp0..\..\apache-jmeter-5.6.3" "%USERPROFILE%\Downloads\apache-jmeter-5.6.3") do (
  if exist "%%~D\bin\jmeter.bat" set "JM=%%~D\bin\jmeter.bat"
  if exist "%%~D\apache-jmeter-5.6.3\bin\jmeter.bat" set "JM=%%~D\apache-jmeter-5.6.3\bin\jmeter.bat"
)
if not defined JM (echo HATA: apache-jmeter-5.6.3 klasoru Belgeler veya Indirilenler'de bulunamadi. & pause & exit /b 1)
where java >nul 2>nul || (echo HATA: Java bulunamadi. Once Java'yi kur. & pause & exit /b 1)
curl -s -f http://localhost:3001/health >nul || (echo HATA: DiDe calismiyor. Once DiDe-Kurulum.bat ile baslat. & pause & exit /b 1)
if exist "%~dp0sonuclar\%AD%.jtl" (echo sonuclar\%AD%.jtl zaten var. Yeniden olcmek icin sonuclar klasorunun adini degistir. & pause & exit /b 1)
if not exist "%~dp0sonuclar" mkdir "%~dp0sonuclar"
call "%JM%" -n "-Jquery=?bbox=%BBOX%" -t "%~dp0events_all.jmx" -l "%~dp0sonuclar\%AD%.jtl" -j "%~dp0sonuclar\%AD%.log" -e -o "%~dp0sonuclar\%AD%_rapor"
if exist "%~dp0sonuclar\%AD%_rapor\index.html" start "" "%~dp0sonuclar\%AD%_rapor\index.html"
pause
