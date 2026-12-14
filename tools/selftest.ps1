# 자체 검사 한 번에 돌리기 (Windows PowerShell에서 실행)
#   4개 구역을 각각 시작 구역으로, 움직임 줄이기 설정, browser 방문 기록 없이(&nohistory=1),
#   실제 마우스와 키보드 입력(input), 화면 크기별 자리(layout). 하나라도 실패하면 종료 코드 1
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
$base = "http://127.0.0.1:$HttpPort/index.html"
# 이름, 주소 뒤 조건, selftest.mjs의 mode
$runs = @(
  @('llm-app', '?selftest=1&h=llm-app', ''),
  @('network', '?selftest=1&h=network', ''),
  @('oop', '?selftest=1&h=oop', ''),
  @('web-api-backend', '?selftest=1&h=web-api-backend', ''),
  @('llm-app reduce', '?selftest=1&h=llm-app', 'reduce'),
  @('llm-app nohistory', '?selftest=1&h=llm-app&nohistory=1', ''),
  @('input', '', 'input'),
  @('layout', '', 'layout')
)
$fail = 0
try {
  foreach ($r in $runs) {
    $name, $query, $mode = $r
    $out = node (Join-Path $PSScriptRoot 'selftest.mjs') "$base$query" $DevPort $mode
    try { $o = $out | ConvertFrom-Json } catch { "$name : 결과를 읽지 못함 ($out)"; $fail++; continue }
    if ($o.errors.Count) { $fail++ }
    $extra = if ($o.history) { ", 방문 기록 $($o.history)" } else { "" }
    "$name (움직임 $($o.motion)$extra): 오류 $($o.errors.Count)개 $($o.errors -join ' | ')"
  }
} finally {
  Stop-Process -Id $edgeP.Id -Force -ErrorAction SilentlyContinue
  Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue
}
if ($fail) { "실패한 실행 $fail 개"; exit 1 } else { "모두 통과" }
