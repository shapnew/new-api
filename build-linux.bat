@echo off
set GOOS=linux
set GOARCH=amd64
set CGO_ENABLED=0
cd /d D:\new-api
D:\Go\bin\go.exe build -o new-api-linux-amd64 .
echo Build finished with exit code %ERRORLEVEL%
