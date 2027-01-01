[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Tag)
$ErrorActionPreference='Stop'
if ($PSScriptRoot -ne 'C:\Input' -or $env:USERNAME -ne 'WDAGUtilityAccount' -or $Tag -notmatch '^run-[0-9a-f]{12}$') {throw 'Requires a fresh Windows Sandbox'}
$spec=Get-Content -LiteralPath 'C:\Input\manifest.json' -Raw|ConvertFrom-Json
if ($Tag -ne $spec.Tag) {throw 'Wrong sandbox test'}
function Record-Step([string]$Step) {Add-Content -LiteralPath 'C:\Results\steps.txt' -Value $Step -Encoding ASCII}
Record-Step 'Sandbox started'
$ProgressPreference='SilentlyContinue'
$working='C:\RCPackages'
$library=Join-Path $env:USERPROFILE '.247ctrl\data'
$vault=Join-Path $library '.vault.key'
$marker=Join-Path $library 'keep-on-upgrade.txt'
$base='http://127.0.0.1:3247/api/'
function Ensure-Condition($Condition,[string]$Failure) {
 if (-not $Condition) {throw $Failure}
}
function Hash-File([string]$File) {
 (Get-FileHash -LiteralPath $File -Algorithm SHA256 -ErrorAction Stop).Hash
}
function Request-Endpoint([string]$Route,$Body=$null,$Headers=@{}) {
 $Headers['X-247']='1'
 $uri=$base+$Route
 if ($null -eq $Body) {return Invoke-RestMethod -UseBasicParsing -Uri $uri -Headers $Headers -Method GET -TimeoutSec 8 -MaximumRedirection 0}
 $type=if ($Body -is [byte[]]) {'application/octet-stream'} else {'application/json'}
 Invoke-RestMethod -UseBasicParsing -Uri $uri -Headers $Headers -Method POST -ContentType $type -Body $Body -TimeoutSec 50 -MaximumRedirection 0
}

function Check-Idle {
 $state=Request-Endpoint 'state'
 Ensure-Condition ($state.mode -eq 'idle' -and -not $state.outputs.Count -and -not $state.jobs.Count) 'Unexpected active output'
 return $state
}
function Check-Retention {
 Ensure-Condition ((Get-Content -LiteralPath $marker) -eq $Tag) 'Data marker was changed'
 Ensure-Condition ((Hash-File $vault) -eq $script:vaultHash) 'Library key was changed'
 Ensure-Condition ((Hash-File $script:clipFile) -eq $script:clipHash) 'Recording was changed'
 $saved=Get-Content -LiteralPath (Join-Path $library 'state.json') -Raw |ConvertFrom-Json
 Ensure-Condition ($saved.videos.Count -eq 1 -and $saved.videos[0].id -eq $script:clipId) 'Saved playlist changed'
 Record-Step 'Library marker key playlist and recording retained'
}
function Test-PackagePlayback([bool]$Fresh) {
 $exe=Join-Path $package.InstallLocation 'app\247ctrl.exe'
 $null=Start-Process -FilePath 'explorer.exe' -ArgumentList ('shell:AppsFolder\'+$package.PackageFamilyName+'!App') -WindowStyle Hidden -PassThru
 for ($i=0;$i -lt 80;$i++) {
  $app=Get-Process -Name 247ctrl -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $exe} | Sort-Object StartTime | Select-Object -First 1
  if ($app) {break}
  Start-Sleep -Milliseconds 250
 }
 Ensure-Condition $app 'Package activation failed'
 try {
  $ready=$false
  for ($i=0;$i -lt 100;$i++) {
   Ensure-Condition (-not $app.HasExited) 'Application exited before playback'
   try {
    $health=Request-Endpoint 'health'
    if ($health.ready -and $health.app -eq '247') {$ready=$true;break}
   } catch {}
   Start-Sleep -Milliseconds 300
  }
  Ensure-Condition $ready 'Application startup timeout'
  $state=Check-Idle
  if ($Fresh) {
   Ensure-Condition (-not $state.videos.Count) 'Unexpected existing library'
   $sample=Request-Endpoint 'rehearse' '{}'
   Ensure-Condition ($sample.frames -ge 144) 'Sample generation failed'
   $headers=@{'X-Name'='sample.mp4';'X-Prepare'='conform';'X-First-Review'=$state.review}
   $uploaded=Request-Endpoint 'upload' ([Convert]::FromBase64String($sample.clip)) $headers
   for ($i=0;$i -lt 100;$i++) {
    $state=Check-Idle
    if ($state.videos.Count -eq 1) {break}
    Start-Sleep -Milliseconds 250
   }
   Ensure-Condition ($state.videos.Count -eq 1) 'Sample import failed'
   $script:clipId=$state.videos[0].id
   Ensure-Condition ($script:clipId -match '^[a-f0-9-]{36}$') 'Unexpected test ID'
   $script:clipFile=Join-Path $library ($script:clipId+'.mp4')
   $script:clipHash=Hash-File $script:clipFile
   $script:vaultHash=Hash-File $vault
   Set-Content -LiteralPath $marker -Value $Tag -Encoding ASCII
   Record-Step 'Created and imported a private sample'
  }
  Check-Retention
  Ensure-Condition ($state.videos[0].id -eq $script:clipId) 'Application loaded a different library'
  $start=@{test=$true;review=$state.review}|ConvertTo-Json -Compress
  $null=Request-Endpoint 'start' $start
  $advanced=$false
  try {
   for ($i=0;$i -lt 80;$i++) {
    Start-Sleep -Milliseconds 300
    $state=Request-Endpoint 'state'
    Ensure-Condition ($state.mode -eq 'test' -and -not $state.outputs.Count) 'Application left private playback mode'
    if ($state.jobs[0].frame -ge 30 -or $state.jobs[0].outputUs -ge 1000000) {$advanced=$true;break}
   }
   Ensure-Condition $advanced 'Video did not advance'
  } finally {$null=Request-Endpoint 'stop' '{}'}
  for ($i=0;$i -lt 80;$i++) {
   Start-Sleep -Milliseconds 250
   if (-not (Request-Endpoint 'state').jobs.Count) {break}
  }
  $null=Check-Idle
  Record-Step 'Private playback advanced and stopped'
 } finally {
  if (-not $app.HasExited) {Stop-Process -InputObject $app -Force}
  for ($i=0;$i -lt 45;$i++) {
   $running=Get-Process -Name 247ctrl -ErrorAction SilentlyContinue|Where-Object {$_.Path -eq $exe}
   if (-not $running) {break}
   Start-Sleep -Milliseconds 300
  }
  Ensure-Condition (-not $running) 'Disposable application processes remained open'
 }
}

function Install-Preview([string]$file,[string]$version) {
 & 'C:\Input\signtool.exe' sign /q /fd SHA256 /sha1 $certificate.Thumbprint $file
 Ensure-Condition ($LASTEXITCODE -eq 0) 'Guest signing failed'
 Add-AppxPackage -Path $file -ErrorAction Stop
 $script:package=Get-AppxPackage -Name '247ctrl.PrivatePreview'
 Ensure-Condition ($package.Version -eq $version -and $package.Status -eq 'Ok') 'Unexpected MSIX registration'
 Ensure-Condition (Test-Path (Join-Path $package.InstallLocation 'PrivatePreview.txt')) 'Missing preview marker'
 Record-Step ('Installed '+$package.Version)
}
try {
 Ensure-Condition (-not (Get-AppxPackage -Name '247ctrl.PrivatePreview')) 'Requires an empty guest'
 Ensure-Condition (-not (Test-Path $library)) 'Unexpected library in guest'
 $null=New-Item -ItemType Directory -Path $working
 $preview=Join-Path $working 'preview.msix'
 Copy-Item -LiteralPath 'C:\Input\preview.msix' -Destination $preview
 Ensure-Condition ((Hash-File $preview) -eq $spec.Hash) 'Package hash mismatch'
 $layout=Join-Path $working 'layout'
 & 'C:\Input\makeappx.exe' unpack /p $preview /d $layout /o
 Ensure-Condition ($LASTEXITCODE -eq 0) 'Package unpack failed'
 $manifest=Join-Path $layout 'AppxManifest.xml'
 [xml]$xml=Get-Content -LiteralPath $manifest -Raw -Encoding UTF8
 $id=$xml.Package.Identity
 Ensure-Condition ($id.Name -eq '247ctrl.PrivatePreview' -and $id.Publisher -eq 'CN=247ctrl Private Preview' -and $id.Version -eq $spec.Version) 'Unexpected identity'
 # Only the disposable guest trusts this short-lived, non-exportable test key.
 $certificate=New-SelfSignedCertificate -Type CodeSigningCert -Subject $id.Publisher -KeyExportPolicy NonExportable -CertStoreLocation 'Cert:\CurrentUser\My' -NotAfter (Get-Date).AddDays(1)
 $public=Export-Certificate -Cert $certificate -FilePath (Join-Path $working 'preview.cer')
 $null=Import-Certificate -FilePath $public.FullName -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople'
 Record-Step 'Guest preview certificate ready'
 Install-Preview $preview $spec.Version
 Test-PackagePlayback $true
 # Synthesize a newer revision of this same build without changing the app.
 $id.Version=$spec.Version -replace '\.0$','.1'
 $xml.Save($manifest)
 $upgrade=Join-Path $working 'upgrade.msix'
 & 'C:\Input\makeappx.exe' pack /d $layout /p $upgrade /o
 Ensure-Condition ($LASTEXITCODE -eq 0) 'Upgrade packaging failed'
 Install-Preview $upgrade $id.Version
 Test-PackagePlayback $false
 Remove-AppxPackage -Package $package.PackageFullName
 Ensure-Condition (-not (Get-AppxPackage -Name '247ctrl.PrivatePreview')) 'Uninstall failed'
 Check-Retention
 Record-Step 'Uninstalled and preserved channel'
 Install-Preview $preview $spec.Version
 Test-PackagePlayback $false
 Record-Step 'PASS'
} catch {
 Record-Step ('Failure at line '+$_.InvocationInfo.ScriptLineNumber+' code '+$_.Exception.HResult)
 if ($_.Exception.Message -match '^[a-zA-Z0-9 .-]{1,90}$') {Record-Step $_.Exception.Message}
 if ($_.Exception.Message -match '0x[0-9a-f]{8}') {Record-Step $Matches[0]}
 Record-Step 'FAIL'
}
