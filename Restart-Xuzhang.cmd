@echo off
setlocal
chcp 65001 >nul
title 序章工作站 - 一键重启
cd /d "%~dp0"
set "XUZHANG_NODE=%~dp0runtime\node\node.exe"
if exist "%XUZHANG_NODE%" goto node_ready
set "XUZHANG_NODE=node"
where node >nul 2>nul
if errorlevel 1 goto missing_node
:node_ready
echo 正在停止序章工作站，项目和批注数据会保留……
"%XUZHANG_NODE%" "%~dp0launcher.cjs" stop
if errorlevel 1 goto stop_failed
echo 正在启动工作站……
"%XUZHANG_NODE%" "%~dp0launcher.cjs" start
if errorlevel 1 goto start_failed
echo.
echo 网页服务重启成功。请回到原项目页面，按 Ctrl+F5 加载最新功能。
echo 本工具不重启 AI 插件连接。若 AI 看不到新接口，请重新连接插件，
echo 或保存工作后完全退出并重新打开 AI 客户端，无需重启电脑。
pause
exit /b 0
:missing_node
echo 未找到 Node.js。请安装项目要求的 Node.js 24，或恢复随程序附带的 runtime。
goto failed
:stop_failed
echo 停止失败，未继续启动。请保留上方错误信息。
echo 如果提示由终端启动，请先在原服务终端按 Ctrl+C，再运行本工具。
goto failed
:start_failed
echo 启动失败。请保留上方错误信息，项目数据没有删除。
:failed
pause
exit /b 1
