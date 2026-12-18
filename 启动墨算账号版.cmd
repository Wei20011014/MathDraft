@echo off
setlocal
chcp 65001 >nul
title MathDraft Local
cd /d "%~dp0" || exit /b 1
set "mathdraftNode=node.exe"
"%mathdraftNode%" --version >nul 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 22 或更高版本。
  pause
  exit /b 1
)
"%mathdraftNode%" "local-account\start.mjs"
if errorlevel 1 pause
