param([string]$JdkHome=$env:JAVA_HOME,[int]$Port=18088,[int]$PgPort=55439,[switch]$UseDevDocker)
$ErrorActionPreference='Stop'
if(!$JdkHome -or !(Test-Path -LiteralPath (Join-Path $JdkHome 'bin/java.exe'))){throw 'Set JAVA_HOME or pass -JdkHome for Java 21'}
if($Port -lt 18000 -or $Port -gt 18999){throw 'Choose an isolated backend port between 18000 and 18999'}
$frontendRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$backendRoot=[IO.Path]::GetFullPath((Join-Path $frontendRoot '../ordering-qr-system-architecture'))
$backendJar=Join-Path $backendRoot 'target/ordering-1.0.0-SNAPSHOT.jar'
if(!(Test-Path -LiteralPath $backendJar)){throw 'Build the current sibling backend JAR first'}
$testDatabase='frontend_hw_'+[guid]::NewGuid().ToString('N').Substring(0,16)
if ($UseDevDocker) {
  $devConfig=Join-Path (Split-Path $backendRoot -Parent) '.local/dastor-dev.env'
  $dev=@{}
  foreach ($line in (Get-Content -LiteralPath $devConfig)) {
    if ($line -match '^(DASTOR_DB_PORT|DB_PASSWORD)=(.*)$') { $dev[$Matches[1]]=$Matches[2] }
  }
  $PgPort=[int]$dev.DASTOR_DB_PORT
  $testPassword=$dev.DB_PASSWORD
  $testUser='ordering'
  $container=docker.exe compose --project-directory $backendRoot --project-name dastor-local-dev `
    --env-file $devConfig -f (Join-Path $backendRoot 'compose.yml') ps -q postgres
  if ($LASTEXITCODE -ne 0 -or $container -notmatch '^[a-f0-9]{12,64}$' -or !$testPassword) {
    throw 'Start the dedicated PostgreSQL with ordering-qr-system-architecture/scripts/integration/start-dev.ps1 first.'
  }
  docker.exe exec $container psql -U $testUser -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $testDatabase;"
  if ($LASTEXITCODE -ne 0) { throw 'Could not create dedicated test database.' }
} else {
  & (Join-Path $backendRoot 'scripts/start-hardware-test-db.ps1') -Port $PgPort
  $backendLocal=Join-Path $backendRoot '.local'
  $testUser='hardware_test'
  $testPassword=[IO.File]::ReadAllText((Join-Path $backendLocal 'hardware-test-password'))
  $env:PGPASSWORD=$testPassword
  try {
    & (Join-Path $backendLocal 'tools/postgresql/pgsql/bin/psql.exe') -h 127.0.0.1 -p $PgPort -U $testUser -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $testDatabase;"
    if($LASTEXITCODE -ne 0){throw 'Could not create dedicated test database'}
  } finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
}
$env:DB_URL="jdbc:postgresql://127.0.0.1:$PgPort/$testDatabase"
$env:DB_USERNAME=$testUser
$env:DB_PASSWORD=$testPassword
$env:JWT_SECRET=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:QR_SECRET=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:DEVICE_JWT_SECRET=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:BOOTSTRAP_ADMIN_USERNAME='frontend-hw-admin'
$env:BOOTSTRAP_ADMIN_PASSWORD=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
$env:SPRING_PROFILES_ACTIVE='dev'
$env:SERVER_PORT="$Port"
$env:PLAYWRIGHT_PORT='5174'
$env:ALLOWED_ORIGINS='http://localhost:5174,http://127.0.0.1:5174'
$env:GUEST_MENU_URL='http://localhost:5174/menu'
$env:TEST_API_URL="http://127.0.0.1:$Port"
$env:VITE_API_URL=$env:TEST_API_URL
$env:VITE_WS_URL="ws://127.0.0.1:$Port/ws"
$env:REAL_HARDWARE_E2E='1'
$env:REAL_E2E='1'
$env:TEST_ADMIN_USERNAME=$env:BOOTSTRAP_ADMIN_USERNAME
$env:TEST_ADMIN_PASSWORD=$env:BOOTSTRAP_ADMIN_PASSWORD
$testLog=Join-Path $frontendRoot '.local'
New-Item -ItemType Directory -Path $testLog -Force | Out-Null
$proc=Start-Process -FilePath (Join-Path $JdkHome 'bin/java.exe') -ArgumentList @('-jar',('"{0}"' -f $backendJar),'--server.address=127.0.0.1') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $testLog 'hardware-e2e-backend.log') -RedirectStandardError (Join-Path $testLog 'hardware-e2e-backend.err.log')
Push-Location $frontendRoot
try {
  $ready=$false
  for($i=0;$i -lt 45;$i++){
    if($proc.HasExited){break}
    try {
      $health=Invoke-RestMethod "$env:TEST_API_URL/actuator/health" -TimeoutSec 2
      if($health.status -eq 'UP'){$ready=$true;break}
    } catch { Start-Sleep -Seconds 1 }
  }
  if(!$ready){throw 'Isolated backend did not become healthy. See .local/hardware-e2e-backend.log.'}
  & npm.cmd exec -- playwright test --config playwright.hardware.config.ts
  if($LASTEXITCODE -ne 0){throw "Hardware E2E failed with exit code $LASTEXITCODE"}
} finally {
  Pop-Location
  if(!$proc.HasExited){Stop-Process -Id $proc.Id}
  Write-Output "Isolated database $testDatabase retained."
}
