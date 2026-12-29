@echo off
chcp 65001 >nul
rem Kadr (JobMatch-dan ayrı, yalnız kadr və əmək haqqı): iki dəfə klikləyin. Sayt http://localhost:3480 ünvanında açılır.
cd /d "%~dp0"
set NEXT_PUBLIC_KADR_APP=1
set PORT=3480
call "%~dp0local\start.bat"
