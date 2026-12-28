@echo off
rem Claude ile birlikte yazildi. "Once" (bbox yok) ve "sonra" (Ankara, yuzde 25 payli bbox) olcumlerini
rem sirayla ucer kez alir. Tekrar sayilari farkli, cunku her olcum yaklasik 1 dakika surmeli.
setlocal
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
if exist "%~dp0sonuclar\uzun" (echo sonuclar\uzun zaten var. Yeniden olcmek icin klasorun adini degistir. & pause & exit /b 1)
mkdir "%~dp0sonuclar\uzun"
for /L %%N in (1,1,3) do (
  call :olc once_%%N 75 ""
  call :olc sonra_%%N 1200 "?bbox=%BBOX%"
)
echo BITTI.
pause
exit /b 0

:olc
rem ping: olcumler arasinda 15 saniye bekleme
ping -n 16 127.0.0.1 >nul
call "%JM%" -n -Jloops=%2 "-Jquery=%~3" -t "%~dp0events_all.jmx" -l "%~dp0sonuclar\uzun\%1.jtl" -j "%~dp0sonuclar\uzun\%1.log" -e -o "%~dp0sonuclar\uzun\%1_rapor"
exit /b 0
