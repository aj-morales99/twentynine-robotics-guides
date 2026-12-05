param(
  [string]$GuideRepo = 'C:\Users\arnee\Documents\00_Improved Code for Mini Hunters\twentynine-robotics-guides',
  [string]$PreviewRoot = 'C:\Users\arnee\Documents\00_Improved Code for Mini Hunters\Guide Previews\Student Guide'
)

$ErrorActionPreference = 'Stop'
$sourceRoot = Join-Path $GuideRepo 'docs\agi'
$outputRoot = Join-Path $PreviewRoot 'agi'
New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $outputRoot 'first-use') -Force | Out-Null

$previewUri = 'http://127.0.0.1:8770/Guide%20Previews/Student%20Guide'
$docsUri = 'http://127.0.0.1:8770/twentynine-robotics-guides/docs'
$styleUri = "$docsUri/assets/css/style.css"
$shellUri = "$docsUri/assets/css/guide-shell.css"
$themeCssUri = "$previewUri/_preview/guide-theme.css"
$themeJsUri = "$previewUri/_preview/guide-theme.js"
$logoUri = "$docsUri/assets/images/twentynine-robotics-logo.svg"

$routes = @(
  @{ Source='index.md'; Output='index.html'; Label='Overview' },
  @{ Source='first-use\first-run.md'; Output='first-use\first-run.html'; Label='Time the first run' },
  @{ Source='front-panel.md'; Output='front-panel.html'; Label='Front panel and saved runs' },
  @{ Source='timer-modes.md'; Output='timer-modes.html'; Label='Offline Mode' },
  @{ Source='online-mode.md'; Output='online-mode.html'; Label='Online Mode' },
  @{ Source='referee.md'; Output='referee.html'; Label='Referee a race' },
  @{ Source='spectator.md'; Output='spectator.html'; Label='Follow a race' },
  @{ Source='troubleshooting.md'; Output='troubleshooting.html'; Label='Troubleshooting' }
)

for ($index = 0; $index -lt $routes.Count; $index++) {
  $route = $routes[$index]
  $source = Join-Path $sourceRoot $route.Source
  $raw = Get-Content -LiteralPath $source -Raw
  $title = [regex]::Match($raw, '(?m)^title:\s*(.+)$').Groups[1].Value.Trim(' "')
  $bodyMarkdown = [regex]::Replace($raw, '\A---\s*\r?\n.*?\r?\n---\s*\r?\n', '', 'Singleline')
  $tempMarkdown = Join-Path $env:TEMP 'agi-guide-preview-body.md'
  $tempFragment = Join-Path $env:TEMP 'agi-guide-preview-fragment.html'
  Set-Content -LiteralPath $tempMarkdown -Value $bodyMarkdown -Encoding utf8
  & npx --yes marked $tempMarkdown -o $tempFragment
  if ($LASTEXITCODE -ne 0) { throw "Markdown rendering failed for $source" }
  $content = Get-Content -LiteralPath $tempFragment -Raw
  $content = $content.Replace('../assets/', "$docsUri/assets/")
  $content = $content.Replace('../../assets/', "$docsUri/assets/")

  $links = foreach ($navRoute in $routes) {
    $href = "$previewUri/agi/" + $navRoute.Output.Replace('\','/')
    $active = if ($navRoute.Output -eq $route.Output) { ' class="active" aria-current="page"' } else { '' }
    '<a data-guide-path="/agi/{0}" href="{1}"{2}>{3}</a>' -f $navRoute.Output.Replace('\','/'), $href, $active, $navRoute.Label
  }
  $previous = if ($index -gt 0) { $routes[$index - 1] } else { $null }
  $next = if ($index -lt $routes.Count - 1) { $routes[$index + 1] } else { $null }
  $sequence = '<span class="sequence-spacer"></span>'
  if ($previous) {
    $previousHref = "$previewUri/agi/" + $previous.Output.Replace('\','/')
    $sequence = '<a class="sequence-link previous" href="{0}"><small>← Previous</small><strong>{1}</strong></a>' -f $previousHref, $previous.Label
  }
  if ($next) {
    $nextHref = "$previewUri/agi/" + $next.Output.Replace('\','/')
    $sequence += '<a class="sequence-link next" href="{0}"><small>Next →</small><strong>{1}</strong></a>' -f $nextHref, $next.Label
  }

  $html = @"
<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>$title · AGI guide preview</title>
  <link rel="stylesheet" href="$styleUri">
  <link rel="stylesheet" href="$shellUri">
  <link rel="stylesheet" href="$themeCssUri">
  <script src="$themeJsUri"></script>
</head>
<body class="kit-page">
  <header class="site-header"><div class="site-header__inner">
    <div class="header-start">
      <button id="menu-toggle" class="menu-toggle" type="button" aria-expanded="false" aria-controls="docs-sidebar"><span aria-hidden="true">☰</span><span>Contents</span></button>
      <a class="brand" href="$previewUri/index.html"><img src="$logoUri" alt="" width="44" height="44"><span><strong>Twentynine Robotics</strong><small>Guides</small></span></a>
    </div>
    <div class="header-actions"><nav class="global-nav"><a href="$previewUri/index.html">Home</a><a href="$previewUri/changelog.html">History</a></nav><button type="button" class="preview-theme-toggle">Light mode</button></div>
  </div></header>
  <div id="sidebar-backdrop" class="sidebar-backdrop" hidden></div>
  <div class="docs-layout">
    <aside id="docs-sidebar" class="docs-sidebar" aria-label="AGI guides">
      <div class="sidebar-product"><span class="product-mark" aria-hidden="true">A</span><span><small>LINE TRACING TIMER</small><strong>AGI</strong></span></div>
      <nav class="chapter-nav kit-tree"><details class="kit-tree__kit active-kit" open><summary><span>AGI Line Tracing Timer</span><span class="tree-status in-progress">Beta</span></summary><div class="kit-tree__children">$($links -join '')</div></details></nav>
    </aside>
    <main class="page-shell">
      <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="$previewUri/index.html">All products</a><span aria-hidden="true">/</span><a href="$previewUri/agi/index.html">AGI Line Tracing Timer</a><span aria-hidden="true">/</span><span aria-current="page">$($route.Label)</span></nav>
      <article class="guide-content">$content</article>
      <nav class="page-sequence" aria-label="Previous and next guide">$sequence</nav>
    </main>
  </div>
  <footer class="site-footer"><p>Twentynine Robotics documentation · AGI beta preview</p></footer>
  <script>
    (function(){
      const button=document.getElementById('menu-toggle');
      const backdrop=document.getElementById('sidebar-backdrop');
      function setMenu(open){document.body.classList.toggle('sidebar-open',open);backdrop.hidden=!open;button.setAttribute('aria-expanded',String(open));}
      button.addEventListener('click',()=>setMenu(!document.body.classList.contains('sidebar-open')));
      backdrop.addEventListener('click',()=>setMenu(false));
      document.getElementById('docs-sidebar').addEventListener('click',e=>{if(e.target.closest('a'))setMenu(false)});
      document.addEventListener('keydown',e=>{if(e.key==='Escape')setMenu(false)});
    })();
  </script>
</body>
</html>
"@
  $destination = Join-Path $outputRoot $route.Output
  Set-Content -LiteralPath $destination -Value $html -Encoding utf8
}

Write-Output "Rendered $($routes.Count) AGI guide pages to $outputRoot"
