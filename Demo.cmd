@echo off
setlocal
if not defined AEB_PYTHON set "AEB_PYTHON=python"
"%AEB_PYTHON%" -IB -X utf8 "%~dp0bridge\server.py" demo
if errorlevel 1 echo See README.md for the Python setup instructions.
pause
