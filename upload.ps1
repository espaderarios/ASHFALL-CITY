Set-Location $PSScriptRoot

function Check($message) {
    if ($LASTEXITCODE -ne 0) { Write-Host "STOPPED: $message" -ForegroundColor Red; exit 1 }
}

foreach ($tool in "git", "gh") {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Host "STOPPED: $tool is not installed." -ForegroundColor Red; exit 1
    }
}

# Log in to GitHub if needed
gh auth status
if ($LASTEXITCODE -ne 0) { gh auth login --web --git-protocol https; Check "GitHub login failed." }
gh auth setup-git
Check "Could not connect Git to GitHub."

# Keep secrets, player data and bulky folders out
$rules = ".env", ".env.*", "!.env.example", "node_modules/", "__pycache__/", ".venv/", "venv/",
         "*.pem", "*.key", "*.db", "*.sqlite", "*.sqlite3", "*.log", "*.zip"
$current = @()
if (Test-Path .gitignore) { $current = @(Get-Content .gitignore) }
$missing = @($rules | Where-Object { $current -notcontains $_ })
if ($missing.Count) { Add-Content .gitignore (@("") + $missing) }

if (-not (Test-Path .git)) { git init -b main; Check "Could not start Git." }

# Set the commit name if Git has none
if (-not (git config user.email)) {
    $me = gh api user | ConvertFrom-Json
    git config user.name $me.login
    git config user.email "$($me.id)+$($me.login)@users.noreply.github.com"
}

git add -A
Check "Could not add the files."

Write-Host "`nFiles to upload:" -ForegroundColor Cyan
git ls-files
if ((Read-Host "`nNo passwords or private files listed? Type yes to upload") -ne "yes") { exit }

git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { git commit -m "Upload project"; Check "Commit failed." }

if ((git remote) -contains "origin") {
    git push -u origin HEAD
} else {
    $name = (Split-Path $PSScriptRoot -Leaf) -replace "[^A-Za-z0-9._-]", "-"
    gh repo create $name --private --source=. --remote=origin --push
}
Check "Upload failed. Read the message above."

Write-Host "`nDone!" -ForegroundColor Green
gh repo view --json url --jq .url
