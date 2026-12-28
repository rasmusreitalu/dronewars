# Deploy – Cloudflare Pages (tasuta)

Kaks versiooni, mõlemad tasuta Cloudflare Pages projekti, direct upload Wrangler CLI kaudu (git'i pole vaja):

| Versioon | Projekt | URL | Kes deploy'ib | Millal |
|---|---|---|---|---|
| **dev** | `dronewars-dev` | `https://dronewars-dev.pages.dev` | agent | iga muudatuse järel – jooksvad muudatused |
| **live** | `dronewars` | `https://dronewars.pages.dev` | agent, AINULT kasutaja käsul | kui kasutaja ütleb "publish live" – see link läheb teistele |

## Ühekordne seadistus (kasutaja teeb)

1. **Cloudflare konto** (tasuta): https://dash.cloudflare.com/sign-up
2. **API token** (et agent saaks deployda ilma brauseri OAuth'ta):
   - Dashboard → paremal üleval profiil → **My Profile → API Tokens → Create Token**
   - "Create Custom Token":
     - Name: `dronewars-deploy`
     - Permissions: **Account → Cloudflare Pages → Edit**
     - Account Resources: sinu konto
   - Create → kopeeri token
   - **Salvesta token faili `C:\DroneWars-dev\.cf-api-token`** (üks rida, ainult token).
     ÄRA kleebi tokenit chati! Fail on .gitignore's ja agent loeb selle ainult deploy käsu keskkonnamuutujaks, ei prindi kunagi välja.
   - Alternatiiv: `npx wrangler login` terminalis (brauseri OAuth) – kredentsiaalid jäävad `%USERPROFILE%\.wrangler` kausta ja agent saab neid kasutada.
3. Ütle agentile "auth valmis" – agent teeb siis:
   - `wrangler pages project create dronewars-dev` ja `wrangler pages project create dronewars`
   - esimese dev deploy'i

## Igapäevane töövoog (agent teeb)

**KOKKULEPE (kasutajaga):** dev deploy tehakse **alati kohe pärast iga muudatust**;
live deploy AINULT kasutaja selgel käsul ("publish live").

```bash
# pärast iga muudatust (dev) – agent teeb automaatselt:
powershell -File scripts/deploy.ps1 -Target dev    # → https://dronewars-dev.pages.dev

# ainult kasutaja käsul "publish live":
powershell -File scripts/deploy.ps1 -Target live   # → https://dronewars.pages.dev
```

`npm run build` teeb enne iga deploy'd tüübikontrolli + produktsioonibuildi (dist/).
Build kasutab vaikimisi base `/` – sobib Pages'i root serving'ule (dev ja live mõlemad).

## Märkused

- Esimene deploy projektile võtab ~1 min; järgmised ~20–30 s. URL aktiveerub kohe.
- Live'i ei deploy'ita kunagi ilma kasutaja selge käsuta.
- Token'i saab igal hetkel dashboardist revoke'ida.
- Gamepad API töötab Pages'is täielikult (top-level leht, mitte iframe).
