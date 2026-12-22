<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>@yield('title') · Nestify Desk</title>
<link rel="icon" href="{{ asset('favicon.svg') }}" type="image/svg+xml">
<link rel="stylesheet" href="{{ asset('assets/css/app.css') }}?v={{ filemtime(public_path('assets/css/app.css')) }}">
</head>
<body>
<div class="auth">
  <div class="sheet @yield('width')">
    <div class="sheet-body">
      <div class="wordmark"><div class="rail-mark auth-mark" role="img" aria-label="nestify"></div><span>Operations</span></div>
      @yield('body')
    </div>
  </div>
</div>
</body>
</html>
