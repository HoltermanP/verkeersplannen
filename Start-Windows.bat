@echo off
rem Start de app op Windows. Dubbelklik; sluit dit venster om te stoppen.
cd /d "%~dp0"
rem Geen geschikte Node.js: zet een eigen kopie in .node (geen beheerdersrechten nodig).
call :geschikt
if errorlevel 1 set "PATH=%~dp0.node;%PATH%"
call :geschikt
if errorlevel 1 (
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\haal-node.ps1
  call :geschikt
)
if errorlevel 1 (
  echo Downloaden van Node.js is niet gelukt. Controleer de internetverbinding en probeer het opnieuw.
  pause
  exit /b 1
)
if not exist node_modules call npm install
if errorlevel 1 goto fout
call npm run build
if errorlevel 1 goto fout
set PORT=5183
set NODE_ENV=production
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 120;$i++){try{Invoke-WebRequest -UseBasicParsing http://localhost:5183/api/gezondheid | Out-Null; Start-Process http://localhost:5183; break}catch{Start-Sleep 1}}"
call npx tsx server/index.ts
:fout
pause
exit /b

:geschikt
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" 2>nul
exit /b %errorlevel%
