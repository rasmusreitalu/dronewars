# Kontrollib DroneWars-dev kataloogi mahtu kokkulepitud kvoodi vastu.
# Kvoot: 50 GB (kasutajaga kokku lepitud). Hoiatus alates 90% (45 GB).
# Väljundikood 0 = OK, 1 = hoiatus või kvoot ületatud (siis PEATUDA ja arutada kasutajaga).
param(
    [double]$QuotaGB = 50,
    [double]$WarningPercent = 90
)

$root = Split-Path -Parent $PSScriptRoot
$bytes = (Get-ChildItem -Path $root -Recurse -File -Force -ErrorAction SilentlyContinue |
    Measure-Object -Property Length -Sum).Sum
if (-not $bytes) { $bytes = 0 }

$gb = [math]::Round($bytes / 1GB, 2)
$percent = [math]::Round(($bytes / ($QuotaGB * 1GB)) * 100, 1)

$status = 'OK'
if ($bytes -ge $QuotaGB * 1GB) { $status = 'ULE KVOODI' }
elseif ($percent -ge $WarningPercent) { $status = 'HOIATUS - lahenemas kvoodile' }

Write-Output "Kataloog: $root"
Write-Output ("Maht:   {0} GB / {1} GB ({2}%)" -f $gb, $QuotaGB, $percent)
Write-Output "Olek:    $status"

if ($status -ne 'OK') { exit 1 }
