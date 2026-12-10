# Run on the Windows PC which already has the Oracle SSH key.
# Download LINKBASE-Oracle-Setup.zip before running. No key is downloaded here.
$ErrorActionPreference = 'Stop'
$keyPath = Join-Path $env:USERPROFILE '.ssh\link-base-cloud-osaka'
if (-not (Test-Path -LiteralPath $keyPath)) { throw 'Oracle SSH key not found on this PC.' }
$downloads = Join-Path $env:USERPROFILE 'Downloads'
$expectedHash = 'a696e8c4be88acad11eeae276e8700e822a0947cba9dd881702a6c37c82cf63d'
$package = Get-ChildItem -LiteralPath $downloads -Filter 'LINKBASE-Oracle-Setup*.zip' |
  Sort-Object LastWriteTime -Descending |
  Where-Object { (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() -eq $expectedHash } |
  Select-Object -First 1
if (-not $package) { throw 'Download the current LINKBASE-Oracle-Setup.zip into Downloads first.' }
$target = 'ubuntu@129.225.206.77'
$sshArgs = @('-o', 'IdentitiesOnly=yes', '-i', $keyPath)
& scp @sshArgs $package.FullName "${target}:/home/ubuntu/linkbase-core-setup.zip"
if ($LASTEXITCODE -ne 0) { throw 'Transfer failed. Server setup was not started.' }
$command = 'umask 077 && mkdir -p /home/ubuntu/linkbase-core-setup && python3 -m zipfile -e /home/ubuntu/linkbase-core-setup.zip /home/ubuntu/linkbase-core-setup && curl -fsSL https://raw.githubusercontent.com/morigu812-svg/My-Links/45624fe1582fd68f5180e94af0ff960e45aa6a16/oracle/deploy/install-core-api.py -o /home/ubuntu/linkbase-core-setup/install-core-api.py && sudo -n python3 /home/ubuntu/linkbase-core-setup/install-core-api.py'
& ssh @sshArgs $target $command
if ($LASTEXITCODE -ne 0) { throw 'Server setup stopped. Do not enable GAS yet.' }
$privateConfig = & ssh @sshArgs $target 'sudo -n cat /var/lib/linkbase-core-private/gas-properties.json'
if ($LASTEXITCODE -ne 0) { throw 'Could not retrieve private GAS configuration.' }
$configText = $privateConfig -join [Environment]::NewLine
$check = $configText | ConvertFrom-Json
if ($check.properties.ORACLE_CORE_SHARED_KEY -notmatch '^[a-f0-9]{64}$') { throw 'Invalid server configuration.' }
Set-Clipboard -Value $configText
Write-Host 'ORACLE CORE READY. Private GAS setup JSON has been copied to the clipboard.'
Write-Host 'Paste it into the ORACLE_SETUP_JSON script property, save, then run finishOracleSetup.'
Write-Host 'Do not paste the clipboard content into chat or screenshots.'
