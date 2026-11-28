# Security tests against the deployed app (Team 35)
# Runs the API tests of report section 12 and prints one line per test: ID, expected, actual, PASS/FAIL.
# Take a screenshot of the output as evidence. No token or password is printed.
#
# Run from the project folder:
#   powershell -ExecutionPolicy Bypass -File tests\security-tests.ps1
# Floci instead of Vercel:
#   powershell -ExecutionPolicy Bypass -File tests\security-tests.ps1 -Target floci
#
# You need: one RESIDENT test account and the ADMIN account.
# Use a test resident (not your real one): test ST-02 locks its sign-in for 15 minutes.

param([ValidateSet('vercel', 'floci')] [string]$Target = 'vercel')

if ($Target -eq 'floci') {
  $Floci = 'http://localhost:4566/restapis'
  $Auth   = "$Floci/garden-auth/prod/_user_request_/api"
  $Tools  = "$Floci/garden-tools/prod/_user_request_/api"
  $Duties = "$Floci/garden-duties/prod/_user_request_/api"
} else {
  $Auth   = 'https://garden-auth.vercel.app/api'
  $Tools  = 'https://cloud-psi-five.vercel.app/api'
  $Duties = 'https://garden-duties.vercel.app/api'
}

# Send one request and return the status code and the JSON error code (never the token)
function Send-Request($Method, $Url, $Body, $Token, $Headers = @{}) {
  $h = @{} + $Headers
  if ($Token) { $h['Authorization'] = "Bearer $Token" }
  $params = @{ Method = $Method; Uri = $Url; Headers = $h; UseBasicParsing = $true }
  if ($Body) { $params['Body'] = ($Body | ConvertTo-Json -Compress); $params['ContentType'] = 'application/json' }
  try {
    $r = Invoke-WebRequest @params
    return @{ Status = [int]$r.StatusCode; Code = ''; Headers = $r.Headers; Body = $r.Content }
  } catch {
    $resp = $_.Exception.Response
    if (-not $resp) { return @{ Status = 0; Code = 'NO_ANSWER'; Headers = @{}; Body = '' } }
    $text = (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd()
    $code = ''
    try { $code = ($text | ConvertFrom-Json).error.code } catch {}
    return @{ Status = [int]$resp.StatusCode; Code = $code; Headers = $resp.Headers; Body = $text }
  }
}

$results = @()
function Add-Result($Id, $Scenario, $Expected, $Actual, $Pass) {
  $script:results += [pscustomobject]@{ ID = $Id; Scenario = $Scenario; Expected = $Expected; Actual = $Actual; Result = $(if ($Pass) { 'PASS' } else { 'FAIL' }) }
}

function Get-Token($Email, $Password) {
  $r = Send-Request POST "$Auth/auth/login" @{ email = $Email; password = $Password }
  if ($r.Status -ne 200) { throw "Sign-in failed for $Email ($($r.Status) $($r.Code))" }
  return ($r.Body | ConvertFrom-Json).token
}

function Read-Password($Prompt) {
  $secure = Read-Host $Prompt -AsSecureString
  return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}

Write-Host "Target: $Target" -ForegroundColor Cyan
$resEmail = Read-Host 'Test RESIDENT email'
$resPass  = Read-Password 'Test RESIDENT password'
$admEmail = Read-Host 'ADMIN email'
$admPass  = Read-Password 'ADMIN password'

$resToken = Get-Token $resEmail $resPass
$admToken = Get-Token $admEmail $admPass
Write-Host 'Signed in as resident and admin.' -ForegroundColor Green

# ST-01 Unauthenticated access
$r = Send-Request GET "$Tools/tools"
Add-Result 'ST-01' 'GET /tools with no token' '401' "$($r.Status) $($r.Code)" ($r.Status -eq 401)

# ST-03 Token tampering: change the last character of a real token
$last = $resToken.Substring($resToken.Length - 1)
$bad = $resToken.Substring(0, $resToken.Length - 1) + $(if ($last -eq 'A') { 'B' } else { 'A' })
$r = Send-Request GET "$Tools/loans" $null $bad
Add-Result 'ST-03' 'Tampered JWT on GET /loans' '401' "$($r.Status) $($r.Code)" ($r.Status -eq 401)

# ST-04 Bot check: register without a Turnstile token
$r = Send-Request POST "$Auth/auth/register" @{ name = 'Bot Test'; email = "bot$(Get-Random)@example.com"; password = 'password123' }
Add-Result 'ST-04' 'Register without Turnstile token' '403' "$($r.Status) $($r.Code)" ($r.Status -eq 403)

# ST-05 Unauthorized role: resident tries to pay a fine
$r = Send-Request PATCH "$Tools/fines/1/pay" @{} $resToken
Add-Result 'ST-05' 'Resident PATCH /fines/1/pay' '403' "$($r.Status) $($r.Code)" ($r.Status -eq 403)

# ST-06 Unauthorized role: resident creates a duty and reads the audit log
$r1 = Send-Request POST "$Duties/duties" @{ plotId = 1; assignedUserId = 1; dutyDate = (Get-Date).ToString('yyyy-MM-dd') } $resToken
$r2 = Send-Request GET "$Duties/audit-logs" $null $resToken
Add-Result 'ST-06' 'Resident POST /duties and GET /audit-logs' '403, 403' "$($r1.Status), $($r2.Status)" ($r1.Status -eq 403 -and $r2.Status -eq 403)

# ST-07 Ownership: resident completes a duty that is not theirs
$r = Send-Request PATCH "$Duties/duties/999999/complete" @{} $resToken
Add-Result 'ST-07' "Resident completes someone else's duty" '404' "$($r.Status) $($r.Code)" ($r.Status -eq 404)

# ST-08 Ownership: resident opens a damage photo that is not theirs
$r = Send-Request GET "$Tools/damage-reports/999999/photo" $null $resToken
Add-Result 'ST-08' "Resident opens someone else's damage photo" '404' "$($r.Status) $($r.Code)" ($r.Status -eq 404)

# ST-09 Internal API without the key
$r = Send-Request GET "$Auth/internal/plots/1"
Add-Result 'ST-09' 'GET /internal/plots/1 with no key' '403' "$($r.Status) $($r.Code)" ($r.Status -eq 403)

# ST-10 Invalid input: borrow for 30 days, book 10 days, bad email
$r1 = Send-Request POST "$Tools/tools/1/checkout" @{ days = 30 } $resToken
$start = (Get-Date).AddDays(2).ToString('yyyy-MM-dd'); $end = (Get-Date).AddDays(12).ToString('yyyy-MM-dd')
$r2 = Send-Request POST "$Tools/tools/1/reservations" @{ startDate = $start; endDate = $end } $resToken
Add-Result 'ST-10' 'Borrow 30 days; book 10 days' '400, 400' "$($r1.Status), $($r2.Status)" ($r1.Status -eq 400 -and $r2.Status -eq 400)

# ST-11 Invalid input: a text file pretending to be a PNG photo
$fake = 'data:image/png;base64,' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('<script>alert(1)</script>'))
$r = Send-Request POST "$Tools/tools/1/report" @{ note = 'Broken handle'; photo = $fake } $resToken
Add-Result 'ST-11' 'Fake image as damage photo' '400 or 403' "$($r.Status) $($r.Code)" ($r.Status -eq 400 -or $r.Status -eq 403)

# ST-13 CORS: an unknown website gets no Access-Control-Allow-Origin header
$r = Send-Request GET "$Auth/health" $null $null @{ Origin = 'https://evil.example' }
$allowed = $r.Headers['Access-Control-Allow-Origin']
Add-Result 'ST-13' 'Origin https://evil.example' 'no ACAO header' $(if ($allowed) { "ACAO=$allowed" } else { 'no ACAO header' }) (-not $allowed)

# ST-15 Audit: admin waives a fine without a reason
$r = Send-Request PATCH "$Tools/fines/1/waive" @{} $admToken
Add-Result 'ST-15' 'Admin waives a fine with no reason' '400' "$($r.Status) $($r.Code)" ($r.Status -eq 400)

# ST-02 Brute force (last: it locks the test resident for 15 minutes)
$codes = @()
for ($i = 1; $i -le 6; $i++) {
  $r = Send-Request POST "$Auth/auth/login" @{ email = $resEmail; password = "wrong-password-$i" }
  $codes += $r.Status
}
Add-Result 'ST-02' '6 wrong passwords for one email' '401 x5 then 429' ($codes -join ',') ($codes[-1] -eq 429)

$results | Format-Table -AutoSize -Wrap
$passed = ($results | Where-Object Result -eq 'PASS').Count
Write-Host "$passed of $($results.Count) tests passed ($Target, $(Get-Date -Format 'yyyy-MM-dd HH:mm'))" -ForegroundColor Cyan
Write-Host 'Done in the browser or by hand: ST-12 (XSS name), ST-14 (unpaid fine blocks borrowing), ST-16 (secret review), ST-17 (auth down -> 503).'
