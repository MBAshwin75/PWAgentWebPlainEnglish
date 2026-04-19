#!/usr/bin/env pwsh

# Test API endpoints for commit functionality

$BACKEND_URL = "http://localhost:3001"

Write-Host "`n========== TESTING WRITE-TESTS ENDPOINT ==========" -ForegroundColor Cyan

# First, we need a framework with sshKey
# Let's simulate what framework-setup would return

$testPayload = @{
    localPath = "d:\AI\PW agent\temp-repos\PlaywrightScriptGenerator-1776511158825"
    frameworkStructure = @{
        baseClassName = "BasePage"
        pageObjectLocation = "pages"
        featureFileLocation = "features"
        existingPages = @()
    }
    scenarioName = "Test Commit Scenario"
    bddSteps = @(
        "Given user is on the homepage",
        "When user clicks the login button",
        "Then user should see the login form"
    )
    autoCommit = $true
    sshKey = $null  # Will use default git credentials
} | ConvertTo-Json -Depth 10

Write-Host "`n📤 Sending test generation request..."
Write-Host "Payload: $testPayload`n"

try {
    $response = Invoke-WebRequest `
        -Uri "$BACKEND_URL/api/write-tests" `
        -Method Post `
        -ContentType "application/json" `
        -Body $testPayload `
        -UseBasicParsing -ErrorAction Stop

    Write-Host "✅ API Response Status: $($response.StatusCode)" -ForegroundColor Green
    Write-Host "`nResponse Body:"
    $responseData = $response.Content | ConvertFrom-Json
    $responseData | ConvertTo-Json -Depth 5 | Write-Host

    if ($responseData.commitResult) {
        Write-Host "`n📌 Commit Result:" -ForegroundColor Yellow
        $responseData.commitResult | ConvertTo-Json | Write-Host
    }
} catch {
    Write-Host "❌ Request failed:" -ForegroundColor Red
    Write-Host $_.Exception.Message
    if ($_.Exception.Response) {
        Write-Host "Response: $($_.Exception.Response.Content)"
    }
}

Write-Host "`n========== TEST COMPLETE ==========" -ForegroundColor Cyan
