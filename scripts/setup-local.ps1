$ErrorActionPreference = "Stop"

$varsPath = Join-Path $PSScriptRoot "..\backend\.dev.vars"
if (-not (Test-Path $varsPath)) {
    Write-Host "Falta backend\.dev.vars. Copiá backend\.dev.vars.example con ese nombre." -ForegroundColor Yellow
    exit 1
}

$secretLine = Get-Content $varsPath | Where-Object { $_ -match '^SETUP_SECRET=' } | Select-Object -First 1
if (-not $secretLine) {
    Write-Host "No se encontró SETUP_SECRET en backend\.dev.vars." -ForegroundColor Red
    exit 1
}
$setupSecret = ($secretLine -replace '^SETUP_SECRET=', '').Trim().Trim('"')

$tenantName = Read-Host "Nombre del comercio"
$slug = Read-Host "Identificador del comercio (ej. pepinos)"
$email = Read-Host "Email del usuario administrador"
$fullName = Read-Host "Nombre del usuario administrador"
$securePassword = Read-Host "Contraseña (mínimo 12 caracteres)" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $payload = @{
        tenantName = $tenantName
        slug = $slug
        email = $email
        fullName = $fullName
        password = $password
    } | ConvertTo-Json

    $result = Invoke-RestMethod -Uri "http://localhost:8787/api/setup/initial" -Method Post -Headers @{ "X-Setup-Secret" = $setupSecret; "Origin" = "http://localhost:8788" } -ContentType "application/json" -Body $payload
    Write-Host "Comercio creado correctamente. Ya podés ingresar en http://localhost:8788/?api=1" -ForegroundColor Green
    Write-Host ("Comercio: " + $result.tenant.name + " (" + $result.tenant.slug + ")")
    Write-Host ("Usuario: " + $result.user.email)
}
catch {
    Write-Host ("No se pudo crear el comercio: " + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
finally {
    if ($pointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
    $password = $null
}
