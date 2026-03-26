$ErrorActionPreference = 'Stop'
$rules = & netsh interface portproxy show v4tov4 | Select-String '^\s*0\.0\.0\.0\s+4040\s+127\.0\.0\.1\s+4040' -Quiet
if ($rules) {
  Write-Host "Resetting stale portproxy rule pointing to 127.0.0.1..."
  netsh interface portproxy reset
}
$wslIp = (& wsl hostname -I).Trim()
if (-not $wslIp) {
  throw 'Unable to determine WSL IP address. Is WSL running?'
}
Write-Host "Mapping 0.0.0.0:4040 -> $wslIp:4040"
netsh interface portproxy add v4tov4 listenport=4040 listenaddress=0.0.0.0 connectport=4040 connectaddress=$wslIp protocol=tcp
if (-Not (Get-NetFirewallRule -DisplayName 'Idris Dashboard' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'Idris Dashboard' -Direction Inbound -LocalPort 4040 -Protocol TCP -Action Allow
} else {
  Write-Host 'Firewall rule already exists.'
}
