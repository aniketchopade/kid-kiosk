@echo off
rem Double-click me. Asks for administrator permission, then runs install.ps1.
powershell -NoProfile -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -NoExit -ExecutionPolicy Bypass -File \"%~dp0install.ps1\"'"
