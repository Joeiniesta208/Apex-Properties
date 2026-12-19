$files = @(
    "index.html",
    "about.html",
    "properties.html",
    "list.html",
    "contact.html",
    "property-details.html",
    "terms.html",
    "admin/index.html",
    "admin/login.html",
    "admin/pending.html"
)

$faviconHtml = '
  <!-- Favicons -->
  <link rel="icon" type="image/svg+xml" href="./assets/images/favicon.svg">
  <link rel="icon" type="image/x-icon" href="./assets/images/favicon.ico">
  <link rel="shortcut icon" href="./assets/images/favicon.ico">
  <link rel="apple-touch-icon" sizes="180x180" href="./assets/images/apple-touch-icon.png">
  <link rel="android-chrome-192x192" href="./assets/images/android-chrome-192x192.png">
  <link rel="android-chrome-512x512" href="./assets/images/android-chrome-512x512.png">
  <meta name="theme-color" content="#173f35">'

foreach ($file in $files) {
    $path = "site\" + $file
    $content = Get-Content -Path $path -Raw
    
    # Find the stylesheet link and insert favicons after it
    $pattern = "(<link rel=\"stylesheet\" href=\".*?\.css\">)"
    $replacement = "`$1" + "`n  <!-- Favicons -->`n  <link rel=`"icon`" type=`"image/svg+xml`" href=\"./assets/images/favicon.svg\">`n  <link rel=`"icon`" type=`"image/x-icon`" href=\"./assets/images/favicon.ico\">`n  <link rel=`"shortcut icon`" href=\"./assets/images/favicon.ico\">`n  <link rel=`"apple-touch-icon`" sizes=`"180x180`" href=\"./assets/images/apple-touch-icon.png\">`n  <link rel=`"android-chrome-192x192`" href=\"./assets/images/android-chrome-192x192.png\">`n  <link rel=`"android-chrome-512x512`" href=\"./assets/images/android-chrome-512x512.png\">`n  <meta name=`"theme-color`" content=`"#173f35`">"
    
    $newContent = [regex]::Replace($content, $pattern, $replacement, [regex]::Options::Multiline)
    
    if ($newContent -eq $content) {
        # Try alternative pattern
        $pattern2 = "(<link rel=`"stylesheet`" href=`").*?(\.css`">)"
        $newContent2 = [regex]::Replace($content, $pattern2, $replacement, [regex]::Options::Multiline)
        if ($newContent2 -ne $content) {
            $newContent = $newContent2
        }
    }
    
    if ($newContent -ne $content) {
        Set-Content -Path "site\" + $file -Encoding UTF8 -Value $newContent
        Write-Host "Updated: $file"
    } else {
        Write-Host "No match found: $file"
    }
}
Write-Host "Done processing all files"