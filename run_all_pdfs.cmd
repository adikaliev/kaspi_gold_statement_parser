@echo off
setlocal

REM Run from repo root (script location)
pushd "%~dp0"

for %%f in (statements\*.pdf) do (
  docker run --rm -v %cd%:/app kaspi-parser python app.py --pdf "statements/%%~nxf" --output "statements/%%~nxf.csv"
)

popd
endlocal
