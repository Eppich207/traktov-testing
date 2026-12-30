@echo off
REM Arma dist\Traktov.exe (un solo archivo con la app, el servidor y el escaner).
REM Requiere el entorno .venv con: mss numpy pillow winsdk pywebview pyinstaller
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo Falta el entorno .venv. Crealo con:  uv venv --python 3.12 .venv  y  uv pip install --python .venv\Scripts\python.exe mss numpy pillow winsdk pywebview pyinstaller
  exit /b 1
)

".venv\Scripts\python.exe" make_icon.py
if errorlevel 1 exit /b 1

".venv\Scripts\python.exe" -m PyInstaller --noconfirm --onefile --noconsole --name Traktov --icon assets\icon.ico ^
  --add-data "index.html;web" --add-data "hud.html;web" --add-data "css;web\css" --add-data "js;web\js" --add-data "planos;web\planos" ^
  --hidden-import winsdk.windows.media.ocr --hidden-import winsdk.windows.graphics.imaging --hidden-import winsdk.windows.storage.streams ^
  --hidden-import clr --collect-all webview ^
  main.py
if errorlevel 1 (
  echo.
  echo No se pudo armar Traktov.exe: el error esta mas arriba. / Build failed: see the error above.
  exit /b 1
)

echo.
echo Listo: dist\Traktov.exe
