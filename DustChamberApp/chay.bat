@echo off
set PATH=D:\dotnet;%PATH%
set NUGET_PACKAGES=D:\nuget
cd /d "%~dp0"
dotnet run
pause
