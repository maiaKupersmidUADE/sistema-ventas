$ErrorActionPreference = "Stop"

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDirectory = Join-Path (Get-Location) "backups"
New-Item -ItemType Directory -Force -Path $backupDirectory | Out-Null
$outputFile = Join-Path $backupDirectory "pepinos-local-$timestamp.sql"

Write-Host "Generando una copia de seguridad de la base local de Pepinos..."
npx wrangler d1 export gestion-comercios-local --local --config backend/wrangler.local.toml --output $outputFile

if ($LASTEXITCODE -ne 0) {
    throw "No se pudo generar la copia de seguridad."
}

$file = Get-Item $outputFile
if ($file.Length -lt 100) {
    throw "La copia generada parece incompleta. No la uses como respaldo."
}

Write-Host ""
Write-Host "Copia creada correctamente:"
Write-Host $file.FullName
Write-Host ("Tamaño: {0:N0} bytes" -f $file.Length)
Write-Host "Guardala también en otro dispositivo o ubicación segura."
