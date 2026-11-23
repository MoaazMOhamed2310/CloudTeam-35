# Deploy tools-service to Floci (local AWS emulator)           owner: Mayan
#
# AWS services used by this component:
#   1. S3               - private bucket garden-damage-photos keeps the damage photos
#   2. Lambda           - garden-tools runs the Express app (lambda.js)
#   3. API Gateway      - REST API "garden-tools" sends every /api/* request to the Lambda
#   + IAM               - garden-tools-role: only this bucket, only its own secret, and logs
#   + Secrets Manager   - garden/tools holds DATABASE_URL and JWT_SECRET (not in a .env on Lambda)
#
# Before running:
#   - Docker Desktop is running and Floci is up:   cd ..\floci ; docker compose up -d
#   - Same steps as Lab 7 (IAM role + policy, zip without .env, Lambda nodejs24.x), plus API Gateway and Secrets Manager
#   - .env in this folder has the real values (it is read here and never uploaded)
# Run from the tools-service folder:   npm run deploy:floci
# Safe to run again: it updates what already exists.

# Windows PowerShell turns AWS CLI messages on stderr into errors, so failures are checked by exit code instead
$ErrorActionPreference = 'Continue'

$Name     = 'garden-tools'
$SecretId = 'garden/tools'
$Bucket   = 'garden-damage-photos'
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
foreach ($key in 'DATABASE_URL', 'JWT_SECRET', 'CORS_ORIGINS') {
  if (-not $vars[$key]) { throw "$key is missing in .env" }
}

# ---------- 0. Is Floci up? ----------
Write-Host '0/7 Checking Floci...'
if (-not (Test-Aws sts get-caller-identity)) { throw 'Floci is not answering on port 4566. Start it: cd ..\floci ; docker compose up -d' }
docker pull public.ecr.aws/lambda/nodejs:24 | Out-Null   # the Lambda runtime image, so the first call is not slow

# ---------- 1. Secrets Manager ----------
Write-Host "1/7 Secrets Manager: $SecretId"
$secretFile = Write-JsonFile 'secret.json' @{
  DATABASE_URL = $vars.DATABASE_URL
  JWT_SECRET   = $vars.JWT_SECRET      # must be the same as auth-service, or every token is refused
}
try {
  if (Test-Aws secretsmanager describe-secret --secret-id $SecretId) {
    Invoke-Aws secretsmanager put-secret-value --secret-id $SecretId --secret-string $secretFile | Out-Null
  } else {
    Invoke-Aws secretsmanager create-secret --name $SecretId --description 'tools-service secrets' --secret-string $secretFile | Out-Null
  }
} finally {
  Remove-Item (Join-Path $Build 'secret.json') -ErrorAction SilentlyContinue   # do not leave secrets on disk
}

# ---------- 2. S3 bucket ----------
Write-Host "2/7 S3: $Bucket (private, encrypted)"
if (-not (Test-Aws s3api head-bucket --bucket $Bucket)) {
  Invoke-Aws s3api create-bucket --bucket $Bucket | Out-Null
}
# Nobody can make the photos public, and every object is encrypted at rest
Test-Aws s3api put-public-access-block --bucket $Bucket `
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true | Out-Null
$encryptionFile = Write-JsonFile 'encryption.json' @{
  Rules = @(@{ ApplyServerSideEncryptionByDefault = @{ SSEAlgorithm = 'AES256' } })
}
Test-Aws s3api put-bucket-encryption --bucket $Bucket --server-side-encryption-configuration $encryptionFile | Out-Null

# ---------- 3. IAM role ----------
Write-Host "3/7 IAM: $Name-role"
$trustFile = Write-JsonFile 'trust.json' @{
  Version   = '2012-10-17'
  Statement = @(@{ Effect = 'Allow'; Principal = @{ Service = 'lambda.amazonaws.com' }; Action = 'sts:AssumeRole' })
}
$policyFile = Write-JsonFile 'policy.json' @{
  Version   = '2012-10-17'
  Statement = @(
    @{ Effect = 'Allow'; Action = 'secretsmanager:GetSecretValue'; Resource = "arn:aws:secretsmanager:${Region}:${Account}:secret:$SecretId*" },
    @{ Effect = 'Allow'; Action = @('s3:PutObject', 's3:GetObject'); Resource = "arn:aws:s3:::$Bucket/*" },
    @{ Effect = 'Allow'; Action = @('logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'); Resource = '*' }
  )
}
if (-not (Test-Aws iam get-role --role-name "$Name-role")) {
  Invoke-Aws iam create-role --role-name "$Name-role" --assume-role-policy-document $trustFile | Out-Null
}
Invoke-Aws iam put-role-policy --role-name "$Name-role" --policy-name "$Name-policy" --policy-document $policyFile | Out-Null
$RoleArn = "arn:aws:iam::${Account}:role/$Name-role"

# ---------- 4. Package the code ----------
Write-Host '4/7 Packaging the code (no .env inside)...'
npm install --omit=dev --no-audit --no-fund | Out-Null
$zip = Join-Path $Build 'function.zip'
if (Test-Path $zip) { Remove-Item $zip }
tar.exe -a -c -f $zip server.js lambda.js package.json controllers db middleware routes services utils node_modules
if ($LASTEXITCODE -ne 0) { throw 'Could not make function.zip' }
$zipArg = 'fileb://' + ($zip -replace '\\', '/')

# ---------- 5. Lambda ----------
Write-Host "5/7 Lambda: $Name"
$envVarsFile = Write-JsonFile 'lambda-env.json' @{
  Variables = @{
    SECRET_ID        = $SecretId
    PHOTO_BUCKET     = $Bucket
    NODE_ENV         = 'production'
    CORS_ORIGINS     = $vars.CORS_ORIGINS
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

# ---------- 6. API Gateway ----------
Write-Host "6/7 API Gateway: $Name"
$existing = & aws --endpoint-url $Endpoint --region $Region apigateway get-rest-apis --query "items[?id=='$Name'].id" --output text
if (-not $existing -or $existing -eq 'None') {
  $tagsFile = Write-JsonFile 'tags.json' @{ 'floci:override-id' = $Name }   # fixed id = stable URL
  Invoke-Aws apigateway create-rest-api --name $Name --description 'Community Garden tools-service' --tags $tagsFile | Out-Null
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
Write-Host "tools-service API on Floci: $Url" -ForegroundColor Cyan
