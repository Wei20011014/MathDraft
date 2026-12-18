@echo off
setlocal
chcp 65001 >nul
title MathDraft
cd /d "%~dp0" || exit /b 1
set "mathdraftNode=node.exe"
set "mathdraftUrl=http://127.0.0.1:5173/"

"%mathdraftNode%" -e "fetch(process.env.mathdraftUrl,{signal:AbortSignal.timeout(2500),redirect:'error'}).then(r=>r.text()).then(s=>process.exit(s.includes('MathDraft')?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 goto running

echo 正在启动墨算，请保留此窗口。按 Ctrl+C 可停止预览。
echo 请在之前使用的浏览器打开 %mathdraftUrl%
"%mathdraftNode%" "node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 5173 --strictPort
if not errorlevel 1 exit /b 0
echo 未能启动预览，请检查上方错误信息。离线版位于 release\MathDraft.html，草稿单独保存。
pause
exit /b 1

:running
echo 墨算已在运行。请在之前使用的浏览器打开 %mathdraftUrl%
pause
