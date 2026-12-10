# Publica Rentify in IIS (laboratorul 8): doua site-uri, fiecare cu domeniul lui, in fata serverului Node.
#   proiect-mvc-demo.com -> site-ul (interfata React + adminul MVC)
#   proiect-api-demo.com -> doar API-ul (/api)
# IIS e proxy invers (URL Rewrite + Application Request Routing); aplicatia ruleaza separat (npm run server:porneste).
#
# Se ruleaza ca ADMINISTRATOR (CMD -> Run as administrator), din folderul proiectului:
#   npm run iis:instaleaza            (sau: powershell -NoProfile -ExecutionPolicy Bypass -File deploy\iis\instaleaza.ps1)
#   npm run iis:sterge                (scoate cele doua site-uri)
# Se poate rula de mai multe ori: site-urile se refac de la zero de fiecare data.
# Fara diacritice in acest fisier: Windows PowerShell 5.1 citeste scripturile fara BOM in alta codificare.
param(
  [int]$Port = 3000,      # portul serverului Node
  [switch]$Sterge         # doar scoate site-urile (si folderele lor din C:\inetpub\rentify)
)
$ErrorActionPreference = 'Stop'

$esteAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $esteAdmin) {
  Write-Host 'Ruleaza ca administrator: Start -> cmd -> click dreapta -> Run as administrator.' -ForegroundColor Red
  exit 1
}

$appcmd = Join-Path $env:windir 'System32\inetsrv\appcmd.exe'
if (-not (Test-Path $appcmd)) { Write-Host 'IIS nu e instalat (lipseste appcmd.exe).' -ForegroundColor Red; exit 1 }
if (-not (Test-Path (Join-Path $env:windir 'System32\inetsrv\rewrite.dll'))) {
  Write-Host 'Lipseste extensia URL Rewrite: https://www.iis.net/downloads/microsoft/url-rewrite' -ForegroundColor Red; exit 1
}
if (-not (Test-Path (Join-Path $env:ProgramFiles 'IIS\Application Request Routing\requestRouter.dll'))) {
  Write-Host 'Lipseste extensia Application Request Routing: https://www.iis.net/downloads/microsoft/application-request-routing' -ForegroundColor Red; exit 1
}

# appcmd cu oprire la eroare (appcmd raporteaza erorile prin codul de iesire, nu prin exceptii).
function Invoke-Appcmd {
  $iesire = & $appcmd @args
  if ($LASTEXITCODE -ne 0) { throw "appcmd $($args -join ' ')`n$iesire" }
  $iesire
}

$radacina = Join-Path $env:SystemDrive 'inetpub\rentify'
$site = @(
  @{ Nume = 'Rentify MVC'; Pool = 'RentifyMvc'; Domeniu = 'proiect-mvc-demo.com'; Dosar = 'mvc' },
  @{ Nume = 'Rentify API'; Pool = 'RentifyApi'; Domeniu = 'proiect-api-demo.com'; Dosar = 'api' }
)

# 1. Scoatem ce exista (site-ul si pool-ul), ca rularea sa fie repetabila.
$siteExistente = (& $appcmd list site) -join "`n"
$poolExistente = (& $appcmd list apppool) -join "`n"
foreach ($s in $site) {
  if ($siteExistente -match [regex]::Escape("SITE `"$($s.Nume)`"")) { Invoke-Appcmd delete site "/site.name:$($s.Nume)" | Out-Null }
  if ($poolExistente -match [regex]::Escape("APPPOOL `"$($s.Pool)`"")) { Invoke-Appcmd delete apppool "/apppool.name:$($s.Pool)" | Out-Null }
}
if ($Sterge) {
  if (Test-Path $radacina) { Remove-Item -Recurse -Force $radacina }
  Write-Host 'Site-urile Rentify au fost scoase din IIS.' -ForegroundColor Green
  exit 0
}

# 2. Proxy-ul ARR, pornit la nivelul serverului IIS:
#    preserveHostHeader  - aplicatia vede domeniul real (proiect-mvc-demo.com), nu localhost:3000;
#    reverseRewriteHost  - oprit: nu mai e nevoie (aplicatia raspunde deja cu domeniul real);
#    includePortInXForwardedFor - oprit: in X-Forwarded-For ajunge doar adresa vizitatorului, fara port
#      (altfel limitarea cererilor ar vedea un "vizitator nou" la fiecare conexiune).
Invoke-Appcmd set config /section:system.webServer/proxy /enabled:true /preserveHostHeader:true `
  /reverseRewriteHostInResponseHeaders:false /commit:apphost | Out-Null
try {
  Invoke-Appcmd set config /section:system.webServer/proxy /includePortInXForwardedFor:false /commit:apphost | Out-Null
} catch {
  Write-Host 'Atentie: versiunea ARR nu permite includePortInXForwardedFor (ARR 3.0 il are).' -ForegroundColor Yellow
}

# 3. Cele doua site-uri: folder cu web.config, pool propriu (fara .NET), legare pe domeniu, portul 80.
foreach ($s in $site) {
  $dosar = Join-Path $radacina $s.Dosar
  New-Item -ItemType Directory -Force $dosar | Out-Null
  $config = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot "$($s.Dosar)\web.config")
  $config = $config.Replace('localhost:3000', "localhost:$Port")
  [IO.File]::WriteAllText((Join-Path $dosar 'web.config'), $config, (New-Object Text.UTF8Encoding $false))

  Invoke-Appcmd add apppool "/name:$($s.Pool)" '/managedRuntimeVersion:' | Out-Null
  Invoke-Appcmd add site "/name:$($s.Nume)" "/physicalPath:$dosar" "/bindings:http/*:80:$($s.Domeniu)" | Out-Null
  Invoke-Appcmd set app "$($s.Nume)/" "/applicationPool:$($s.Pool)" | Out-Null
  # Erorile aplicatiei (404, 401, 409 cu JSON) ajung neschimbate la browser, nu inlocuite cu paginile IIS.
  Invoke-Appcmd set config "$($s.Nume)" /section:system.webServer/httpErrors /existingResponse:PassThrough /commit:apphost | Out-Null
  Write-Host "Site creat: http://$($s.Domeniu)  ->  localhost:$Port  (folder: $dosar)" -ForegroundColor Green
}

# 4. Verificare: raspunde serverul Node prin IIS?
foreach ($adresa in @('http://proiect-mvc-demo.com/api/auth/csrf', 'http://proiect-api-demo.com/auth/csrf')) {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 $adresa
    Write-Host "OK  $adresa -> $($r.StatusCode)"
  } catch {
    $cod = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { $_.Exception.Message }
    Write-Host "NU  $adresa -> $cod" -ForegroundColor Yellow
    if ($cod -eq 502) { Write-Host '    502 = IIS merge, dar serverul Node e oprit: npm run server:porneste' -ForegroundColor Yellow }
  }
}
