@echo off
set GOOS=linux
set GOARCH=amd64
set CGO_ENABLED=0
cd /d D:\new-api
go build -trimpath -ldflags "-s -w -X github.com/QuantumNous/new-api/common.Version=v1.0.0-rc.52-custom" -o new-api-linux-amd64 .
echo Build finished with exit code %ERRORLEVEL%
