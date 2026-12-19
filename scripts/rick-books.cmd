@echo off
title Rick Books
cd /d "%~dp0.."
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts\rick-books.ts
if errorlevel 1 pause
