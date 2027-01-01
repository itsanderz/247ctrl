# Run a preview in an isolated, offline Windows Sandbox. The host never imports
# a certificate or installs a package. Only test results are mapped read/write.
[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][string]$Package,
 [string]$Sdk
)
$ErrorActionPreference='Stop'
if (!$Sdk) {
 $Sdk=(Get-ChildItem -Path (Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin\10.*\x64') -Directory |
  Where-Object {Test-Path (Join-Path $_.FullName 'signtool.exe')} |
  Sort-Object {[version]$_.Parent.Name} -Descending | Select-Object -First 1).FullName
}
$file=Get-Item -LiteralPath $Package
if ($file.Name -notmatch '^247ctrl-([0-9]+\.[0-9]+\.[0-9]+\.0)-x64-preview\.msix$') {throw 'Pass a private preview MSIX.'}
$version=$Matches[1]
$sandbox=(Get-Command 'WindowsSandbox.exe' -CommandType Application).Source
$wsbCli=(Get-Command wsb.exe -CommandType Application).Source
function Get-SandboxIds {
 $response=& $wsbCli list --raw |ConvertFrom-Json
 if ($LASTEXITCODE -or $null -eq $response) {throw 'Cannot check active Sandbox sessions'}
 foreach ($vm in $response.WindowsSandboxEnvironments) {if ($vm.Id) {[guid]$vm.Id}}
}
if (@(Get-SandboxIds).Count) {throw 'Close the current sandbox first.'}
$mem=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
$free=$mem.CommitLimit-$mem.CommittedBytes
$ram=if ($free -ge 6GB) {2048} else {throw ('Insufficient committed-memory headroom '+[math]::Round($free/1GB,2)+' GiB')}
Write-Output ('Available commit '+[math]::Round($free/1GB,2)+' GiB. Guest budget '+$ram+' MiB.')

$tag='run-'+[guid]::NewGuid().ToString('N').Substring(0,12)
$folder=Join-Path $PSScriptRoot "app\dist\msix-qa\$tag"
$inputDir=(New-Item -ItemType Directory -Path (Join-Path $folder 'input') -Force).FullName
$outputDir=(New-Item -ItemType Directory -Path (Join-Path $folder 'results')).FullName
$staged=Join-Path $inputDir 'preview.msix'
Copy-Item -LiteralPath $file.FullName -Destination $staged
$manifest=@{Tag=$tag;Version=$version;Hash=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash}
foreach ($name in 'signtool.exe','signtool.exe.manifest','mssign32.dll','wintrust.dll','AppxPackaging.dll','AppxSip.dll','OpcServices.dll','makeappx.exe') {
 Copy-Item -LiteralPath (Join-Path $Sdk $name) -Destination $inputDir
}
foreach ($type in 'Appx','Signing') {
 Copy-Item -Path (Join-Path $Sdk "Microsoft.Windows.Build.$type.*.manifest") -Destination $inputDir
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'msix-guest.ps1') -Destination $inputDir
$manifest |ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $inputDir 'manifest.json') -Encoding ASCII
$wsb=Join-Path $folder 'offline.wsb'
$xml=@"
<Configuration>
 <Networking>Disable</Networking>
 <vGPU>Disable</vGPU>
 <AudioInput>Disable</AudioInput>
 <VideoInput>Disable</VideoInput>
 <PrinterRedirection>Disable</PrinterRedirection>
 <ClipboardRedirection>Disable</ClipboardRedirection>
 <MemoryInMB>$ram</MemoryInMB>
 <MappedFolders>
  <MappedFolder>
   <HostFolder>$([Security.SecurityElement]::Escape($inputDir))</HostFolder>
   <SandboxFolder>C:\Input</SandboxFolder>
   <ReadOnly>true</ReadOnly>
  </MappedFolder>
  <MappedFolder>
   <HostFolder>$([Security.SecurityElement]::Escape($outputDir))</HostFolder>
   <SandboxFolder>C:\Results</SandboxFolder>
   <ReadOnly>false</ReadOnly>
  </MappedFolder>
 </MappedFolders>
 <LogonCommand><Command>powershell.exe -NoLogo -NonInteractive -NoProfile -ExecutionPolicy RemoteSigned -File C:\Input\msix-guest.ps1 -Tag $tag</Command></LogonCommand>
</Configuration>
"@
[xml]$parsed=$xml
$parsed.Save($wsb)
Write-Output "Disposable offline sandbox $tag"
$process=Start-Process -FilePath $sandbox -ArgumentList ('"'+$wsb+'"') -WindowStyle Hidden -PassThru
$timeout=360
$end=[datetime]::UtcNow.AddSeconds($timeout)
$log=Join-Path $outputDir 'steps.txt'
$last=0
try {
while ([datetime]::UtcNow -lt $end) {
 Start-Sleep -Seconds 2
 if (Test-Path -LiteralPath $log) {
  $steps=@(Get-Content -LiteralPath $log)
  while ($last -lt $steps.Count) {
   $step=$steps[$last++]
   if ($step -match '^[a-zA-Z0-9 /_.-]{1,140}$') {Write-Output $step}
   if ($step -eq 'PASS') {return}
   if ($step -eq 'FAIL') {throw 'Rehearsal failed inside the disposable Windows Sandbox'}
  }
 }
 if ($process.HasExited -and $process.ExitCode) {throw ('Sandbox exited before testing. Code '+$process.ExitCode)}
}
throw 'Windows Sandbox did not return a result within its test window.'
} finally {
 # Only close the isolated guest that proves ownership of this unique test's
 # mapped input and output. Never close a guest by name or process ID.
 $running=@(Get-SandboxIds)
 if ($running.Count -eq 1 -and (Test-Path -LiteralPath $log)) {
  $id=$running[0].ToString()
  $proof=Join-Path $outputDir 'guest-proof.txt'
  if (Test-Path -LiteralPath $proof) {throw 'Stale guest identity'}
  $verify='powershell.exe -NoProfile -NonInteractive -Command "if ((Get-Content C:\Input\manifest.json -Raw | ConvertFrom-Json).Tag -eq ''{0}'') {{ Set-Content C:\Results\guest-proof.txt {1} }}"' -f $tag,$id
  $null=& $wsbCli exec --id $id --run-as ExistingLogin --command $verify
  for ($i=0;$i -lt 10 -and -not (Test-Path -LiteralPath $proof);$i++) {Start-Sleep -Milliseconds 500}
  if ((Get-Content -LiteralPath $proof) -ne $id) {throw 'Could not confirm ownership. Guest left running.'}
  $null=& $wsbCli stop --id $id --raw
  if ($LASTEXITCODE) {throw 'Sandbox close failed'}
  Write-Output 'Closed the verified disposable guest.'
 } elseif ($running.Count) {Write-Warning 'Guest identity is ambiguous. No sandbox was closed.'}
}
