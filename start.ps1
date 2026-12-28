# Запуск Полупокера: поднимает Docker, собирает контейнеры и печатает ссылку для друзей.
Set-Location $PSScriptRoot

function Test-Docker { cmd /c "docker info >nul 2>nul"; return $LASTEXITCODE -eq 0 }

if (-not (Test-Docker)) {
  Write-Host "Запускаю Docker Desktop..."
  $exe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path $exe) { Start-Process $exe }
  for ($i = 0; $i -lt 90 -and -not (Test-Docker); $i++) { Start-Sleep -Seconds 2 }
  if (-not (Test-Docker)) { Write-Host "Docker не поднялся. Открой Docker Desktop вручную и запусти скрипт снова." -ForegroundColor Red; exit 1 }
}

Write-Host "Собираю и запускаю..."
docker compose up -d --build
if ($LASTEXITCODE -ne 0) { Write-Host "Сборка не удалась, ошибка выше." -ForegroundColor Red; exit 1 }

Write-Host "Жду ссылку от Cloudflare..."
$url = $null
for ($i = 0; $i -lt 60 -and -not $url; $i++) {
  Start-Sleep -Seconds 1
  $logs = cmd /c "docker compose logs tunnel 2>&1" | Out-String
  $m = [regex]::Matches($logs, 'https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com')
  if ($m.Count -gt 0) { $url = $m[$m.Count - 1].Value }
}

if ($url) {
  Set-Clipboard -Value $url
  Write-Host ""
  Write-Host "  Ссылка для друзей: $url" -ForegroundColor Green
  Write-Host "  Она уже в буфере обмена. Если не открывается, подожди полминуты."
  Write-Host "  Для тебя: http://localhost:3100"
  Write-Host "  Остановить: docker compose down"
} else {
  Write-Host "Ссылка не нашлась, смотри: docker compose logs tunnel" -ForegroundColor Yellow
}
