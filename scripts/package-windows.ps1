param([string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw -LiteralPath (Join-Path $repo 'package.json') | ConvertFrom-Json).version
$cache = Join-Path $repo '.build/downloads'
$stage = Join-Path $repo ('.build/xuzhang-' + $version + '-windows-x64-' + [guid]::NewGuid().ToString('N').Substring(0,8))
$dist = if ($OutputDirectory) { [IO.Path]::GetFullPath($OutputDirectory) } else { Join-Path $repo 'dist' }
New-Item -ItemType Directory -Force -Path $cache,$dist | Out-Null
if (Test-Path -LiteralPath $stage) { throw "Build directory exists: $stage. Rename it before rebuilding." }
New-Item -ItemType Directory -Path $stage | Out-Null
function Fetch-Verified($url, $name, $sha) {
    $target = Join-Path $cache $name
    if (!(Test-Path -LiteralPath $target)) { Invoke-WebRequest -Uri $url -OutFile $target -UseBasicParsing }
    if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sha) { throw "Checksum mismatch: $name" }
    return $target
}
$nodeZip = Fetch-Verified 'https://nodejs.org/dist/v24.21.0/node-v24.21.0-win-x64.zip' 'node.zip' '158f7685b44de51f6c0df1d153526cbcd3e1bc739a8dfc607721cef75de9e541'
$pythonZip = Fetch-Verified 'https://www.python.org/ftp/python/3.13.15/python-3.13.15-embed-amd64.zip' 'python.zip' 'd1f04d990aee1253d8569e8e5104e30fa9f5fa830899f14843448872d936a2cf'
$wheel = Fetch-Verified 'https://files.pythonhosted.org/packages/55/f2/7ebe366f633f30a6ad105f650f44f24f98cb1335c4157d21ae47138b3482/pypdf-6.10.0-py3-none-any.whl' 'pypdf.zip' '90005e959e1596c6e6c84c8b0ad383285b3e17011751cedd17f2ce8fcdfc86de'
$nodeUnzip=Join-Path $stage '_node'
Expand-Archive -LiteralPath $nodeZip -DestinationPath $nodeUnzip
New-Item -ItemType Directory -Path (Join-Path $stage 'runtime/node'),(Join-Path $stage 'runtime/python') | Out-Null
Copy-Item -LiteralPath (Join-Path $nodeUnzip 'node-v24.21.0-win-x64/node.exe') -Destination (Join-Path $stage 'runtime/node')
Copy-Item -LiteralPath (Join-Path $nodeUnzip 'node-v24.21.0-win-x64/LICENSE') -Destination (Join-Path $stage 'runtime/node/LICENSE')
# This is the verified temporary runtime extraction created above, inside this build only.
$resolvedUnzip = (Resolve-Path -LiteralPath $nodeUnzip).Path
if (!$resolvedUnzip.StartsWith((Resolve-Path -LiteralPath $stage).Path + [IO.Path]::DirectorySeparatorChar)) { throw 'Unsafe temporary path' }
Remove-Item -LiteralPath $resolvedUnzip -Recurse -Force
Expand-Archive -LiteralPath $pythonZip -DestinationPath (Join-Path $stage 'runtime/python')
Expand-Archive -LiteralPath $wheel -DestinationPath (Join-Path $stage 'runtime/python')
& (Join-Path $stage 'runtime/node/node.exe') (Join-Path $repo 'scripts/build.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
& python -X utf8 (Join-Path $repo 'scripts/package-python-deps.py') (Join-Path $stage 'runtime/python')
if ($LASTEXITCODE -ne 0) { throw 'Bundled Word/PPT dependencies failed verification' }
# Explicit source allowlist; never copy a development data directory or browser export.
$files = 'rule-center.js','paper-rule-trace.js','paper-feedback.js','wikiskill-workstation.js','wikiskill-bridge.py','wikiskill-project.md','requirements-presentation.txt','presentation-workspace.js','presentation-review.js','presentation-export.cjs','export-confirmation.cjs','template-features.js','export-presentation.py','storage-diagnostics.cjs','project-migration.cjs','project-migration-worker.cjs','writing-cases.js','project-catalog.cjs','final-review.js','final-review-findings.js','final-review-service.js','terminology.js','terminology-analysis.js','terminology-service.js','text-diff.js','task-context.js','state-transition.js','workspace-response.js','material-records.js','material-analysis.js','material-service.js','material-files.js','material-preview.py','writing-brief.js','paper-design.js','paper-plan.js','paper-studio.js','paper-expressions.js','paper-conclusions.js','paper-analysis.js','paper-analysis-ui.js','paper_series.py','workstation-search.js','focused-read.js','chapter-workflow.js','chapter-checks.js','comment-anchors.js','comment-learning.js','comment-learning-service.js','comment-learning-mcp.js','word-export.js','export-word.py','full-manuscript.js','comment-feed.js','text-colors.js','text-strikes.js','paper-docx.js','parse-paper-docx.py','figure_scope.py','word_figures.py','pdf_figures.py','extract-document-figures.py','document-figures.js','image-album-import.js','image-album-plan.js','image-albums.js','material-card-groups.js','reference-pdf.js','requirements-document-figures.txt','runtime-status.cjs','chapter-composition.js','paper-capabilities.js','paper-media.js','results-workspace.js','research-judgment.js','figure-workspace.js','supplement-notes.js','thought-map.js','workspace-transfer.js','manuscript-preview.js','app.js','index.html','style.css','server.js','store.js','project-archive.js','ai-comments.js','comment-merge.js','comment-recovery-ui.js','project-archive-ui.js','software-board.js','drama-script.js','project-input.js','project-storage.cjs','project-entry.cjs','version-history.js','context-packet.js','impact-precheck.js','approval-inbox.js','precheck-settings.js','runtime.cjs','launcher.cjs','mcp-server.js','manuscript.json','paper-presets.js','problem-origin.js','dual-argument.js','dual-argument-ui.js','intro-manuscript.js','intro-manuscript-ui.js','argument-draft.js','methods-workspace.js','methods-workspace-ui.js','image-preview.js','methods-review.js','methods-review-ui.js','image-preview-ui.js','image-thumbnail.py','figure-cards.js','figure-files.js','relations.js','draft-edit.js','asset-search.js','extract_asset.py','claims.js','discussion-review.js','package.json','package-lock.json','LICENSE','README.md','CHANGELOG.md','THIRD_PARTY_NOTICES.md','Start-Xuzhang.cmd','Restart-Xuzhang.cmd','Stop-Xuzhang.cmd','Open-Data.cmd'
$files += 'local-manuscript.js'
foreach($file in $files) { Copy-Item -LiteralPath (Join-Path $repo $file) -Destination $stage }
Copy-Item -LiteralPath (Join-Path $repo 'skills') -Destination $stage -Recurse
Copy-Item -LiteralPath (Join-Path $repo 'template-methods') -Destination $stage -Recurse
Copy-Item -LiteralPath (Join-Path $repo 'vendor') -Destination $stage -Recurse
& (Join-Path $stage 'runtime/node/node.exe') (Join-Path $repo 'scripts/prepare-wikiskill-share.cjs') $stage
if ($LASTEXITCODE -ne 0) { throw 'WikiSkill share preparation failed' }
Copy-Item -LiteralPath (Join-Path $repo 'scientific-skills.js') -Destination $stage
Copy-Item -LiteralPath (Join-Path $repo 'figure-workspace.js') -Destination $stage
Copy-Item -LiteralPath (Join-Path $repo 'figure-workspace-ui.js') -Destination $stage

# Only ship documentation text. Local screenshots may show an author's workspace.
$docsRoot = (Resolve-Path (Join-Path $repo 'docs')).Path
Get-ChildItem -LiteralPath $docsRoot -Recurse -File -Filter '*.md' | ForEach-Object {
  $target = Join-Path (Join-Path $stage 'docs') $_.FullName.Substring($docsRoot.Length + 1)
  New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
  Copy-Item -LiteralPath $_.FullName -Destination $target
}
Copy-Item -LiteralPath (Join-Path $repo 'node_modules') -Destination $stage -Recurse
# ZipFile includes dependency files whose Windows hidden attribute would be skipped by Compress-Archive.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = Join-Path $dist ('xuzhang-' + $version + '-windows-x64.zip')
if (Test-Path -LiteralPath $zip) { $zip = Join-Path $dist ('xuzhang-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-windows-x64.zip') }
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip,[IO.Compression.CompressionLevel]::Optimal,$true)
$sum = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText((Join-Path $dist 'SHA256SUMS.txt'),$sum + '  ' + [IO.Path]::GetFileName($zip) + "`n")
Write-Output "Built: $zip"
