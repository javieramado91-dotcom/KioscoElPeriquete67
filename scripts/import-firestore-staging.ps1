[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-z0-9]{20}$')]
  [string]$StagingProjectRef,

  [Parameter(Mandatory = $true)]
  [string]$BackupPath,

  [switch]$Resume
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$productionRef = 'uxdnedasfycjuopplrdh'
if ($StagingProjectRef -eq $productionRef) {
  throw 'La referencia indicada es producción; este script solo permite ramas de staging.'
}

$backup = Get-Item -LiteralPath $BackupPath -ErrorAction Stop
if ($backup.PSIsContainer) {
  throw 'BackupPath debe ser un archivo JSON.'
}
Get-Command npm.cmd -ErrorAction Stop | Out-Null

$oldUrl = $env:SUPABASE_URL
$oldServiceKey = $env:SUPABASE_SERVICE_ROLE_KEY
$oldStagingRef = $env:SUPABASE_STAGING_PROJECT_REF
$secureKey = $null
$plainKey = $null
$keyPointer = [IntPtr]::Zero
$locationPushed = $false

try {
  $secureKey = Read-Host 'Pegá la clave service_role DE ESTA RAMA (no se mostrará)' -AsSecureString
  if ($secureKey.Length -eq 0) {
    throw 'No se ingresó ninguna clave.'
  }

  $keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
  $plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)

  $env:SUPABASE_URL = "https://$StagingProjectRef.supabase.co"
  $env:SUPABASE_STAGING_PROJECT_REF = $StagingProjectRef
  $env:SUPABASE_SERVICE_ROLE_KEY = $plainKey

  $repoRoot = Split-Path -Parent $PSScriptRoot
  Push-Location -LiteralPath $repoRoot
  $locationPushed = $true
  if ($Resume) {
    & npm.cmd run firestore:import -- $backup.FullName --staging --apply --resume
  }
  else {
    & npm.cmd run firestore:import -- $backup.FullName --staging --apply
  }
  if ($LASTEXITCODE -ne 0) {
    throw "El importador terminó con código $LASTEXITCODE. Revisá el resultado antes de reintentar."
  }
}
finally {
  if ($locationPushed) {
    Pop-Location
  }

  if ($null -eq $oldUrl) { Remove-Item Env:SUPABASE_URL -ErrorAction SilentlyContinue }
  else { $env:SUPABASE_URL = $oldUrl }
  if ($null -eq $oldServiceKey) { Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY -ErrorAction SilentlyContinue }
  else { $env:SUPABASE_SERVICE_ROLE_KEY = $oldServiceKey }
  if ($null -eq $oldStagingRef) { Remove-Item Env:SUPABASE_STAGING_PROJECT_REF -ErrorAction SilentlyContinue }
  else { $env:SUPABASE_STAGING_PROJECT_REF = $oldStagingRef }

  if ($keyPointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer)
  }
  if ($null -ne $secureKey) {
    $secureKey.Dispose()
  }
  $plainKey = $null
}
