@echo off
set GOOS=linux
set GOARCH=amd64
set CGO_ENABLED=0
cd /d D:\new-api
go build -o new-api-linux-amd64 .
echo Build finished with exit code %ERRORLEVEL%
