param(
    [ValidateSet('dev', 'live')]
    [string]$Target = 'dev'
)

# Deploy DroneWars Cloudflare Pages'i. Kasutus:
#   powershell -File scripts/deploy.ps1 -Target dev    # jooksvad muudatused
#   powershell -File scripts/deploy.ps1 -Target live   # AINULT kasutaja käsul!
# Kredentsiaalid loetakse failidest (gitignore'itud): .cf-api-token, .cf-account-id

$env:PATH = "C:\Users\rasmus\Tools\nodejs;$env:PATH"
Set-Location C:\DroneWars-dev

$env:CLOUDFLARE_API_TOKEN = (Get-Content .cf-api-token -Raw).Trim()
$env:CLOUDFLARE_ACCOUNT_ID = (Get-Content .cf-account-id -Raw).Trim()
$env:WRANGLER_SEND_METRICS = "false"
$env:CI = "true"

# 2>&1 | Write-Host hoiab native stderr'i (vite hoiatused) skripti sees,
# et väline shell ei tõlgendaks edukat deploy'd veaks. $LASTEXITCODE säilib.
if ($Target -eq 'dev') {
    & npm run deploy:dev 2>&1 | Write-Host
} else {
    & npm run deploy:live 2>&1 | Write-Host
}

$code = $LASTEXITCODE
if ($code -ne 0) { exit $code }
exit 0
