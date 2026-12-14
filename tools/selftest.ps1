# 자체 검사 한 번에 돌리기: 4개 구역을 각각 시작 구역으로 + 움직임 줄이기 설정 (Windows PowerShell에서 실행)
# headless Edge는 Git Bash에서 띄우면 출력이 비므로 PowerShell에서 띄움
# 쓰는 법: powershell -File tools\selftest.ps1 [-Python <python.exe 경로>]
param(
  [string]$Python = "$env:LOCALAPPDATA\Python\bin\python.exe",
  [string]$Edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  [int]$HttpPort = 8765,
  [int]$DevPort = 9333
)
$root = Split-Path $PSScriptRoot -Parent
$prof = Join-Path $env:TEMP "fpv-selftest-edge"
$srv = Start-Process $Python -ArgumentList '-m', 'http.server', "$HttpPort", '--bind', '127.0.0.1' -WorkingDirectory $root -PassThru -WindowStyle Hidden
$edgeP = Start-Process $Edge -ArgumentList '--headless=new', "--remote-debugging-port=$DevPort", "--user-data-dir=$prof", 'about:blank' -PassThru
$fail = 0
try {
  foreach ($run in @('llm-app', 'network', 'oop', 'web-api-backend', 'llm-app reduce')) {
    $h, $m = $run.Split(' ')
    $out = node (Join-Path $PSScriptRoot 'selftest.mjs') "http://127.0.0.1:$HttpPort/index.html?selftest=1&h=$h" $DevPort $m
    try { $o = $out | ConvertFrom-Json } catch { "$run : 결과를 읽지 못함 ($out)"; $fail++; continue }
    if ($o.errors.Count) { $fail++ }
    "$run (움직임 $($o.motion)): 오류 $($o.errors.Count)개 $($o.errors -join ' | ')"
  }
} finally {
  Stop-Process -Id $edgeP.Id -Force -ErrorAction SilentlyContinue
  Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue
}
if ($fail) { "실패한 실행 $fail 개"; exit 1 } else { "모두 통과" }
