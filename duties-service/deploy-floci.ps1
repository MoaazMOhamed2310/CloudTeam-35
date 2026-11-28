# Deploy duties-service to Floci (local AWS emulator)          owner: Mahmoud
#
# AWS services used by this component:
#   1. Lambda           - garden-duties runs the Express app (lambda.js)
#   2. API Gateway      - REST API "garden-duties" sends every /api/* request to the Lambda
#   3. Secrets Manager  - garden/duties holds DATABASE_URL, JWT_SECRET, INTERNAL_API_KEY
#   4. CloudWatch       - log group (14 days), metric "ForecastFailures" when Open-Meteo fails, and an alarm on it
#   + IAM               - garden-duties-role lets the Lambda read only its own secret and write logs
#
# Service-to-service call: the Lambda calls auth-service on Floci (garden-auth API Gateway),
# so deploy auth-service first (Moaaz's deploy-floci.ps1).
#
# Before running:
#   - Docker Desktop is running and Floci is up:   cd ..\floci ; docker compose up -d
#   - Same steps as Lab 7 (IAM role + policy, zip without .env, Lambda nodejs24.x), plus API Gateway and Secrets Manager
#   - .env in this folder has the real values (it is read here and never uploaded)
# Run from the duties-service folder:   .\deploy-floci.ps1
# Safe to run again: it updates what already exists.

# Windows PowerShell turns AWS CLI messages on stderr into errors, so failures are checked by exit code instead
$ErrorActionPreference = 'Continue'

$Name     = 'garden-duties'
$SecretId = 'garden/duties'
$Stage    = 'prod'
$Region   = 'us-east-1'
$Account  = '000000000000'           # Floci's account id
$Endpoint = 'http://localhost:4566'
$Build    = Join-Path $PSScriptRoot 'build'

Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force $Build | Out-Null

# Run an AWS CLI command against Floci and stop if it fails
function Invoke-Aws {
  & aws --endpoint-url $Endpoint --region $Region @args
  if ($LASTEXITCODE -ne 0) { throw "Failed: aws $($args -join ' ')" }
}
# Run an AWS CLI command and only report whether it worked (used to check if something exists)
function Test-Aws {
  & aws --endpoint-url $Endpoint --region $Region @args 2>&1 | Out-Null
  return ($LASTEXITCODE -eq 0)
}
# Write JSON without a BOM (the AWS CLI cannot read a BOM) and return it as file://...
function Write-JsonFile($fileName, $object) {
  $path = Join-Path $Build $fileName
  [IO.File]::WriteAllText($path, (ConvertTo-Json -InputObject $object -Depth 10 -Compress))
  return 'file://' + ($path -replace '\\', '/')
}

# ---------- Read .env ----------
$envFile = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path $envFile)) { throw '.env not found. Copy .env.example to .env and fill it in.' }
$vars = @{}
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([A-Z_]+)\s*=\s*(.*)$') { $vars[$Matches[1]] = $Matches[2].Trim() }
}
foreach ($key in 'DATABASE_URL', 'JWT_SECRET', 'INTERNAL_API_KEY', 'CORS_ORIGINS') {
  if (-not $vars[$key]) { throw "$key is missing in .env" }
}

# ---------- 0. Is Floci up? ----------
Write-Host '0/7 Checking Floci...'
if (-not (Test-Aws sts get-caller-identity)) { throw 'Floci is not answering on port 4566. Start it: cd ..\floci ; docker compose up -d' }
docker pull public.ecr.aws/lambda/nodejs:24 | Out-Null   # the Lambda runtime image, so the first call is not slow
if (-not (Test-Aws lambda get-function --function-name garden-auth)) { throw 'garden-auth is not on Floci yet. Run auth-service\deploy-floci.ps1 first.' }
# Inside Docker the Lambda reaches Floci by its container name "floci", not "localhost"
$AuthUrl = "http://floci:4566/restapis/garden-auth/$Stage/_user_request_/api"   # authClient adds /internal/...

# ---------- 1. Secrets Manager ----------
Write-Host "1/7 Secrets Manager: $SecretId"
$secretFile = Write-JsonFile 'secret.json' @{
  DATABASE_URL         = $vars.DATABASE_URL
  JWT_SECRET           = $vars.JWT_SECRET
  INTERNAL_API_KEY     = $vars.INTERNAL_API_KEY
}
try {
  if (Test-Aws secretsmanager describe-secret --secret-id $SecretId) {
    Invoke-Aws secretsmanager put-secret-value --secret-id $SecretId --secret-string $secretFile | Out-Null
  } else {
    Invoke-Aws secretsmanager create-secret --name $SecretId --description 'duties-service secrets' --secret-string $secretFile | Out-Null
  }
} finally {
  Remove-Item (Join-Path $Build 'secret.json') -ErrorAction SilentlyContinue   # do not leave secrets on disk
}

# ---------- 2. IAM role ----------
Write-Host "2/7 IAM: $Name-role"
$trustFile = Write-JsonFile 'trust.json' @{
  Version   = '2012-10-17'
  Statement = @(@{ Effect = 'Allow'; Principal = @{ Service = 'lambda.amazonaws.com' }; Action = 'sts:AssumeRole' })
}
$policyFile = Write-JsonFile 'policy.json' @{
  Version   = '2012-10-17'
  Statement = @(
    @{ Effect = 'Allow'; Action = 'secretsmanager:GetSecretValue'; Resource = "arn:aws:secretsmanager:${Region}:${Account}:secret:$SecretId*" },
    @{ Effect = 'Allow'; Action = @('logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'); Resource = '*' }
  )
}
if (-not (Test-Aws iam get-role --role-name "$Name-role")) {
  Invoke-Aws iam create-role --role-name "$Name-role" --assume-role-policy-document $trustFile | Out-Null
}
Invoke-Aws iam put-role-policy --role-name "$Name-role" --policy-name "$Name-policy" --policy-document $policyFile | Out-Null
$RoleArn = "arn:aws:iam::${Account}:role/$Name-role"

# ---------- 3. Package the code ----------
Write-Host '3/7 Packaging the code (no .env inside)...'
npm install --omit=dev --no-audit --no-fund | Out-Null
$zip = Join-Path $Build 'function.zip'
if (Test-Path $zip) { Remove-Item $zip }
tar.exe -a -c -f $zip server.js lambda.js package.json controllers db middleware routes services utils node_modules
if ($LASTEXITCODE -ne 0) { throw 'Could not make function.zip' }
$zipArg = 'fileb://' + ($zip -replace '\\', '/')

# ---------- 4. Lambda ----------
Write-Host "4/7 Lambda: $Name"
$envVarsFile = Write-JsonFile 'lambda-env.json' @{
  Variables = @{
    SECRET_ID        = $SecretId
    NODE_ENV         = 'production'
    CORS_ORIGINS     = $vars.CORS_ORIGINS
    AUTH_SERVICE_URL = $AuthUrl
    GARDEN_LATITUDE  = $(if ($vars.GARDEN_LATITUDE)  { $vars.GARDEN_LATITUDE }  else { '30.0444' })
    GARDEN_LONGITUDE = $(if ($vars.GARDEN_LONGITUDE) { $vars.GARDEN_LONGITUDE } else { '31.2357' })
  }
}
if (Test-Aws lambda get-function --function-name $Name) {
  Invoke-Aws lambda update-function-code --function-name $Name --zip-file $zipArg | Out-Null
  Start-Sleep -Seconds 3
  Invoke-Aws lambda update-function-configuration --function-name $Name --environment $envVarsFile --timeout 30 --memory-size 512 | Out-Null
} else {
  Invoke-Aws lambda create-function --function-name $Name --runtime nodejs24.x --handler lambda.handler `
    --role $RoleArn --zip-file $zipArg --timeout 30 --memory-size 512 --environment $envVarsFile | Out-Null
}

# ---------- 5. API Gateway ----------
Write-Host "5/7 API Gateway: $Name"
$existing = & aws --endpoint-url $Endpoint --region $Region apigateway get-rest-apis --query "items[?id=='$Name'].id" --output text
if (-not $existing -or $existing -eq 'None') {
  $tagsFile = Write-JsonFile 'tags.json' @{ 'floci:override-id' = $Name }   # fixed id = stable URL
  Invoke-Aws apigateway create-rest-api --name $Name --description 'Community Garden duties-service' --tags $tagsFile | Out-Null
}
$rootId = & aws --endpoint-url $Endpoint --region $Region apigateway get-resources --rest-api-id $Name --query "items[?path=='/'].id" --output text
$proxyId = & aws --endpoint-url $Endpoint --region $Region apigateway get-resources --rest-api-id $Name --query "items[?path=='/{proxy+}'].id" --output text
if (-not $proxyId -or $proxyId -eq 'None') {
  $proxyId = & aws --endpoint-url $Endpoint --region $Region apigateway create-resource --rest-api-id $Name --parent-id $rootId --path-part '{proxy+}' --query id --output text
}
if (-not (Test-Aws apigateway get-method --rest-api-id $Name --resource-id $proxyId --http-method ANY)) {
  Invoke-Aws apigateway put-method --rest-api-id $Name --resource-id $proxyId --http-method ANY --authorization-type NONE | Out-Null
}
$lambdaArn = "arn:aws:lambda:${Region}:${Account}:function:$Name"
Invoke-Aws apigateway put-integration --rest-api-id $Name --resource-id $proxyId --http-method ANY --type AWS_PROXY `
  --integration-http-method POST --uri "arn:aws:apigateway:${Region}:lambda:path/2015-03-31/functions/$lambdaArn/invocations" | Out-Null
Test-Aws lambda add-permission --function-name $Name --statement-id apigateway-invoke --action lambda:InvokeFunction `
  --principal apigateway.amazonaws.com --source-arn "arn:aws:execute-api:${Region}:${Account}:$Name/*/*/*" | Out-Null
Invoke-Aws apigateway create-deployment --rest-api-id $Name --stage-name $Stage | Out-Null

# ---------- 6. CloudWatch ----------
Write-Host '6/7 CloudWatch: log group, metric filter, alarm'
$LogGroup = "/aws/lambda/$Name"
Test-Aws logs create-log-group --log-group-name $LogGroup | Out-Null   # fails quietly if it already exists
Test-Aws logs put-retention-policy --log-group-name $LogGroup --retention-in-days 14 | Out-Null
# Every "Forecast unavailable" log line (Open-Meteo down or slow) adds 1 to GardenDuties/ForecastFailures
$metricOk = Test-Aws logs put-metric-filter --log-group-name $LogGroup --filter-name forecast-failures `
  --filter-pattern '"Forecast unavailable"' `
  --metric-transformations 'metricName=ForecastFailures,metricNamespace=GardenDuties,metricValue=1,defaultValue=0'
# Alarm when Open-Meteo fails 3 times or more in 5 minutes
$alarmOk = Test-Aws cloudwatch put-metric-alarm --alarm-name garden-duties-forecast-failing `
  --alarm-description 'Open-Meteo failed 3+ times in 5 minutes' --namespace GardenDuties --metric-name ForecastFailures `
  --statistic Sum --period 300 --evaluation-periods 1 --threshold 3 --comparison-operator GreaterThanOrEqualToThreshold `
  --treat-missing-data notBreaching
if ($metricOk -and $alarmOk) { Write-Host '   Metric filter + alarm ready' -ForegroundColor Green }
else { Write-Host '   Floci did not accept the metric filter or alarm (logs still work)' -ForegroundColor Yellow }

# ---------- 7. Test ----------
$Url = "$Endpoint/restapis/$Name/$Stage/_user_request_/api"
Write-Host "7/7 Testing $Url/health (the first call starts the Lambda, give it a few seconds)..."
try {
  $health = Invoke-RestMethod -Uri "$Url/health" -TimeoutSec 90
  Write-Host ('   ' + ($health | ConvertTo-Json -Compress)) -ForegroundColor Green
} catch {
  Write-Host "   Health check failed: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "   Lambda logs:  aws logs tail /aws/lambda/$Name"
}
Write-Host ''
Write-Host "duties-service API on Floci: $Url" -ForegroundColor Cyan
