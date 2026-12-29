$env:PATH = "C:\Users\rasmus\Tools\nodejs;C:\Users\rasmus\Tools\git\cmd;$env:PATH"
Set-Location C:\DroneWars-dev
npm run balance:sweep 2>&1 | Out-String -Width 250
