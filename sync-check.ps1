# Base Desk: why does this Windows PC not show my notes?
# Looks at the sync settings of your Obsidian vault, asks your own Google Drive where the notes are, and can point this PC to them.
# It never shows your key, sends it only to Google (as GSync does), and deletes nothing. It changes a setting only if you type a number.
& {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $tokenUrl = 'https://oauth2.googleapis.com/token'; $api = 'https://www.googleapis.com/drive/v3'
  $isFolder = 'application/vnd.google-apps.folder'

  # ---- this PC ----
  $list = "$env:APPDATA\obsidian\obsidian.json"
  if (-not (Test-Path $list)) { Write-Host 'Obsidian has no vault on this PC yet. Open it and make one.'; return }
  $vaults = @((Get-Content $list -Raw -Encoding UTF8 | ConvertFrom-Json).vaults.PSObject.Properties.Value | Where-Object { Test-Path -LiteralPath $_.path } | Sort-Object ts -Descending)
  if (-not $vaults.Count) { Write-Host 'No vault found on this PC.'; return }
  Write-Host ''; Write-Host 'VAULTS ON THIS PC'
  $n = 0; $rows = @()
  foreach ($v in $vaults) {
    $n++; $set = Join-Path $v.path '.obsidian\plugins\gsync\data.json'
    $here = @(Get-ChildItem -LiteralPath $v.path -Recurse -File | Where-Object { $_.FullName -notmatch '[\\/]\.' }).Count
    $rows += [pscustomobject]@{ path = $v.path; set = $set; sync = (Test-Path -LiteralPath $set); files = $here }
    Write-Host ("  {0}) {1}   files: {2}   sync: {3}" -f $n, $v.path, $here, $(if (Test-Path -LiteralPath $set) { 'set up' } else { 'NOT set up' }))
  }
  $able = @($rows | Where-Object { $_.sync })
  if (-not $able.Count) { Write-Host ''; Write-Host 'PROBLEM: sync is not set up in any vault here. In Obsidian: Settings, Base Desk, Google Drive sync (GSync), Sign in and set up.'; return }
  $me = $able[0]
  if ($able.Count -gt 1) {
    $k = Read-Host 'Which vault should show your notes? Type its number'
    if ($k -notmatch '^\d+$' -or [int]$k -lt 1 -or [int]$k -gt $rows.Count -or -not $rows[[int]$k - 1].sync) { Write-Host 'That vault has no sync. Nothing was changed.'; return }
    $me = $rows[[int]$k - 1]
  }
  $data = Get-Content -LiteralPath $me.set -Raw -Encoding UTF8 | ConvertFrom-Json; $s = $data.settings
  Write-Host ''; Write-Host "CHECKING $($me.path)"
  if (-not $s -or -not $s.clientId -or -not $s.clientSecret) { Write-Host 'PROBLEM: the Client ID or Client secret is missing. Paste the same ones as on the iPad.'; return }
  if (-not $s.refreshToken) { Write-Host 'PROBLEM: this PC is not signed in to Google. In GSync tap Sign in with Google.'; return }
  $uses = [string]$s.remoteFolder; if (-not $uses) { $uses = 'Obsidian/' + (Split-Path $me.path -Leaf) }
  Write-Host "  Drive folder set here: $uses"

  # ---- Google Drive ----
  try { $t = Invoke-RestMethod -Method Post -Uri $tokenUrl -Body @{ client_id = $s.clientId; client_secret = $s.clientSecret; refresh_token = $s.refreshToken; grant_type = 'refresh_token' } }
  catch { Write-Host 'PROBLEM: Google did not accept the sign-in. In GSync sign out, then Sign in with Google again.'; if ($_.ErrorDetails.Message -match '"error":\s*"([a-z_]+)"') { Write-Host "  Google says: $($Matches[1])" }; return }
  $head = @{ Authorization = "Bearer $($t.access_token)" }
  function Find([string]$q) {
    $all = @(); $next = ''
    do {
      $u = "$api/files?pageSize=1000&fields=nextPageToken,files(id,name,mimeType,modifiedTime,parents)&q=" + [uri]::EscapeDataString($q); if ($next) { $u += '&pageToken=' + [uri]::EscapeDataString($next) }
      $r = Invoke-RestMethod -Uri $u -Headers $head; $all += @($r.files); $next = $r.nextPageToken
    } while ($next)
    return $all
  }
  function Info([string]$id) { return Invoke-RestMethod -Uri "$api/files/$([uri]::EscapeDataString($id))?fields=id,name,mimeType,parents,trashed" -Headers $head }
  function Tally([string]$id) {
    $files = 0; $last = ''; $todo = @($id); $rounds = 0
    while ($todo.Count -and $rounds -lt 200) {
      $rounds++; $now = @($todo | Select-Object -First 20); $todo = @($todo | Select-Object -Skip 20)
      foreach ($f in @(Find ('(' + (($now | ForEach-Object { "'$_' in parents" }) -join ' or ') + ') and trashed = false'))) {
        if ($f.name.StartsWith('.')) { continue }
        if ($f.mimeType -eq $isFolder) { $todo += $f.id } else { $files++; $m = ([string]$f.modifiedTime); if ($f.modifiedTime -is [datetime]) { $m = $f.modifiedTime.ToString('s') }; if ($m -gt $last) { $last = $m } }
      }
    }
    return [pscustomobject]@{ files = $files; last = $last }
  }
  try {
    $who = [string](Invoke-RestMethod -Uri "$api/about?fields=user(emailAddress)" -Headers $head).user.emailAddress
    Write-Host ("  Google account: {0}" -f ($who -replace '^(.{2}).*(@.*)$', '$1***$2'))
    Write-Host '  Looking in your Drive, one moment...'
    $found = @{}
    foreach ($o in @(Find "name = 'Obsidian' and mimeType = '$isFolder' and trashed = false")) { foreach ($f in @(Find "'$($o.id)' in parents and mimeType = '$isFolder' and trashed = false")) { if (-not $f.name.StartsWith('.')) { $found[$f.id] = "Obsidian/$($f.name)" } } }
    foreach ($b in @(Find "name = 'Base' and mimeType = '$isFolder' and trashed = false")) { if ($b.name -cne 'Base') { continue }; foreach ($p in @($b.parents)) { if ($p -and -not $found.ContainsKey($p)) { $f = Info $p; if (-not $f.trashed -and $f.name -ne 'Obsidian') { $found[$p] = $f.name } } } }
    # the folder this PC uses now, found the way GSync finds it, without making a new one
    $mine = @()
    if ($uses -match '^id:\s*([\w-]{10,})$' -or $uses -match 'drive\.google\.com/(?:drive/(?:u/\d+/)?folders/|open\?id=)([\w-]{10,})') { $mine = @($Matches[1]) }
    else { $mine = @('root'); foreach ($part in @($uses -split '[\\/]' | ForEach-Object { $_.Trim() } | Where-Object { $_ })) { $next = @(); foreach ($p in $mine) { $next += @(Find "'$p' in parents and name = '$($part -replace '\\', '\\' -replace "'", "\'")' and mimeType = '$isFolder' and trashed = false" | ForEach-Object { $_.id }) }; $mine = $next } }
    foreach ($m in $mine) { if ($m -and $m -ne 'root' -and -not $found.ContainsKey($m)) { $found[$m] = $uses } }
    $dirs = @(); foreach ($id in @($found.Keys)) { $c = Tally $id; $dirs += [pscustomobject]@{ id = $id; name = $found[$id]; files = $c.files; last = $c.last; mine = ($mine -contains $id) } }
  } catch { Write-Host 'PROBLEM: Google Drive did not answer.'; if ([string]$_.ErrorDetails.Message -match 'accessNotConfigured|has not been used|disabled') { Write-Host '  Turn on the Google Drive API for this key (SYNC.md, part 1, step 4).' } else { Write-Host "  $($_.Exception.Message)" }; return }
  $dirs = @($dirs | Sort-Object files -Descending)
  if (-not $dirs.Count) { Write-Host 'PROBLEM: this Google account has no synced notes. On the iPad check that the Google account is the same, then Sync now there.'; return }

  Write-Host ''; Write-Host 'NOTES FOLDERS IN YOUR DRIVE'
  $n = 0; foreach ($d in $dirs) { $n++; Write-Host ("  {0}) {1}   files: {2}   last change: {3}{4}" -f $n, $d.name, $d.files, $(if ($d.last) { $d.last.Substring(0, [Math]::Min(10, $d.last.Length)) } else { '-' }), $(if ($d.mine) { '   <- this PC uses this one' } else { '' })) }
  Write-Host ''
  $best = $dirs[0]; $twins = @($dirs | Where-Object { $_.mine }).Count -gt 1
  if ($best.files -eq 0) { Write-Host 'PROBLEM: all of them are empty. The iPad has not sent its notes to this account. On the iPad tap Sync now and check the Google account.'; return }
  if ($twins) { Write-Host 'PROBLEM: Drive has two folders with the same name, so this PC can take the empty one.' }
  elseif (-not $best.mine) { Write-Host "PROBLEM: this PC syncs another folder. Most of your notes are in number 1, $($best.name)." }
  elseif ($me.files -lt $best.files / 2) { Write-Host "The folder is right, but only $($me.files) of about $($best.files) files are on this PC. Connecting it again makes it compare everything." }
  else { Write-Host "Sync looks fine: this PC has $($me.files) files and Drive has $($best.files). Open this vault in Obsidian: $($me.path)"; return }
  $k = Read-Host 'Type the number of the folder with your notes to use it here (Enter = change nothing)'
  if ($k -notmatch '^\d+$' -or [int]$k -lt 1 -or [int]$k -gt $dirs.Count) { Write-Host 'Nothing was changed.'; return }
  $pick = $dirs[[int]$k - 1]

  # ---- the fix ----
  if (Get-Process -Name Obsidian -ErrorAction SilentlyContinue) { Write-Host 'Please close Obsidian now (all its windows). Waiting...'; while (Get-Process -Name Obsidian -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 500 }; Start-Sleep -Seconds 1 }
  $utf8 = New-Object Text.UTF8Encoding($false)
  $keep = Join-Path $env:LOCALAPPDATA 'BaseDesk'; New-Item -ItemType Directory -Force -Path $keep | Out-Null
  Copy-Item -LiteralPath $me.set -Destination (Join-Path $keep 'gsync-settings-before.json') -Force
  $data = Get-Content -LiteralPath $me.set -Raw -Encoding UTF8 | ConvertFrom-Json # as Obsidian left it
  $data.settings | Add-Member -NotePropertyName remoteFolder -NotePropertyValue "id:$($pick.id)" -Force
  foreach ($x in 'state', 'configState') { $data | Add-Member -NotePropertyName $x -NotePropertyValue ([pscustomobject]@{}) -Force } # compare everything again; nothing counts as deleted
  $data | Add-Member -NotePropertyName syncInProgress -NotePropertyValue $false -Force
  [IO.File]::WriteAllText($me.set, ($data | ConvertTo-Json -Depth 50), $utf8)
  Write-Host "Done. This PC now uses $($pick.name), with $($pick.files) files."
  Write-Host "Open Obsidian, open the vault $(Split-Path $me.path -Leaf), press Sync now, and leave it open until it finishes."
}
