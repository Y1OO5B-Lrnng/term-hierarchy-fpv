# 자체 검사 한 번에 돌리기 (Windows PowerShell에서 실행)
#   4개 구역을 각각 시작 구역으로, 움직임 줄이기 설정, browser 방문 기록 없이(&nohistory=1),
#   3인칭으로 시작(&view=3), 3인칭 끔(&view=1only), 1배보다 작은 배율 주소(&zoom=0.5),
#   실제 마우스와 키보드 입력(input), 화면 크기별 자리(layout). 하나라도 실패하면 종료 코드 1
#   다른 세션과 함께 돌릴 때는 -HttpPort, -DevPort를 서로 다르게 줌
# headless Edge는 Git Bash에서 띄우면 출력이 비므로 PowerShell에서 띄움
# 쓰는 법: powershell -File tools\selftest.ps1 [-Python <python.exe 경로>]
param(
  [string]$Python = "$env:LOCALAPPDATA\Python\bin\python.exe",
  [string]$Edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  [int]$HttpPort = 8765,
  [int]$DevPort = 9333
)
$root = Split-Path $PSScriptRoot -Parent
$prof = Join-Path $env:TEMP "fpv-selftest-edge-$DevPort"   # 포트마다 따로 둬서 다른 세션의 검사와 섞이지 않게 함
# 이 프로필로 뜬 Edge(앞 실행이 남긴 자식 process 포함)가 없어질 때까지 기다림. 최대 10초이고, 넘으면 멈춤.
# 남아 있으면 프로필을 지우지 못하거나, 새 Edge가 남은 쪽에 넘기고 바로 끝나 DevTools port가 열리지 않음
function Wait-MyEdgeGone {
  for ($i = 0; $i -lt 50; $i++) {
    $left = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$prof*" })
    if (-not $left.Count) { return }
    Start-Sleep -Milliseconds 200
  }
  $left | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500
}
Wait-MyEdgeGone
# 프로필은 실행마다 새로 만듦: cache가 남아 있으면 index.html이 cache보다 오래된 파일일 때 http.server가 304로 답해 옛 페이지를 씀
if (Test-Path $prof) { try { Remove-Item $prof -Recurse -Force -ErrorAction Stop } catch { "Edge 프로필을 지우지 못함 ($prof): $_" } }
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
  @('llm-app view3', '?selftest=1&h=llm-app&view=3', ''),
  @('llm-app 1only', '?selftest=1&h=llm-app&view=1only', ''),
  @('llm-app zoom0.5', '?selftest=1&h=llm-app&zoom=0.5', ''),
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
    # 3인칭 카드 겹침(개관-4 기준 5번): 비율과 기준을 적음. 기준을 넘으면 페이지가 errors에 넣으므로 여기서 따로 세지 않음
    if ($o.third -and $o.third.screen) {
      $max = if ($null -ne $o.third.screen.overlapCaseMax) { "$($o.third.screen.overlapCaseMax)%" } else { "없음" }
      $extra += ", 3인칭 겹침 $($o.third.screen.overlapCasePct)% (기준 $max)"
    }
    # input의 1번 휠 검사를 검사 환경이 느려 다시 했으면 그 횟수를 적음
    if ($o.info -and $o.info.third -and $o.info.third.wheelTry -gt 1) { $extra += ", 휠 검사 $($o.info.third.wheelTry)번 시도" }
    "$name (움직임 $($o.motion)$extra): 오류 $($o.errors.Count)개 $($o.errors -join ' | ')"
  }
} finally {
  Stop-Process -Id $edgeP.Id -Force -ErrorAction SilentlyContinue
  Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue
  Wait-MyEdgeGone
}
if ($fail) { "실패한 실행 $fail 개"; exit 1 } else { "모두 통과" }
