// 자체 검사 실행기: headless Edge를 DevTools protocol(CDP)로 조종함 (보통은 tools/selftest.ps1이 부름)
// 쓰는 법: node tools/selftest.mjs <url> <DevTools port> [mode] [사진 폴더]
//   mode 없음, reduce: ?selftest=1 페이지를 열고 #selftest 결과 JSON을 출력함 (reduce는 움직임 줄이기 설정)
//   input: 실제 마우스와 키보드 입력(Input.dispatchMouseEvent, dispatchKeyEvent)으로 카드 누르기와 Tab 초점을 검사함 (다듬기-1)
//   layout: 1600×900, 1280×720, 1000×700, 800×600에서 위 막대, 아래 상자, 2D 지도, 선 범례의 자리를 검사함 (다듬기-1).
//           사진 폴더를 주면 크기마다 화면을 찍어 둠
// 가상 시간(--virtual-time-budget)을 쓰면 requestAnimationFrame이 멈춰 날아가기 animation이 끝나지 않으므로 실제 시간으로 기다림
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const [url, port, mode = "", shotDir] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 150; i++) {                            // Edge가 앞 실행의 프로필을 놓는 데 10초 넘게 걸리는 때가 있어 30초까지 기다림
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = list.find((t) => t.type === "page");
    if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
  } catch {}
  await sleep(200);
}
if (!ws) { console.log(JSON.stringify({ errors: [`DevTools port ${port}에 붙지 못함 (Edge가 뜨지 않음)`] })); process.exit(1); }
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const wait = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || expression);
  return r.result && r.result.result && r.result.result.value;
};
const size = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const done = (o) => { console.log(JSON.stringify(o)); process.exit(0); };

await size(1600, 900);
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: mode === "reduce" ? "reduce" : "no-preference" }] });

if (mode === "" || mode === "reduce") {
  await send("Page.navigate", { url });
  for (let i = 0; i < 600; i++) {
    await sleep(500);
    const v = await ev("(document.getElementById('selftest')||{}).textContent||''");
    if (v) { console.log(v); process.exit(0); }
  }
  console.log("TIMEOUT"); process.exit(1);
}

// 페이지를 열고 첫 용어에 설 때까지 기다림. url의 ?뒤에 붙일 조건을 받음
async function open(query) {
  await send("Page.navigate", { url: url + query });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    if (await ev("!!(window.fpv && fpv.state().term && !fpv.state().flying)")) { await sleep(300); return; }
  }
  throw new Error("페이지가 열리지 않음: " + query);
}
async function mouseClick(x, y) {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await sleep(150);                                       // 사람이 누르는 시간. 이 사이에 시점이 돌면 손을 뗄 때 카드가 밀려나 있음
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}
async function key(k, code, vk) {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
}
// 3인칭 검사용 (개관-4)
const keyEv = async (o) => {
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...o });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: o.key, code: o.code, windowsVirtualKeyCode: o.windowsVirtualKeyCode, modifiers: o.modifiers || 0 });
};
const KEY_V = { key: "v", code: "KeyV", windowsVirtualKeyCode: 86 }, KEY_HV = { key: "ㅍ", code: "KeyV", windowsVirtualKeyCode: 86 };
const KEY_ESC = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, KEY_MINUS = { key: "-", code: "Minus", windowsVirtualKeyCode: 189, text: "-" };
// 휠 한 칸은 deltaY 100. 화면 가운데(1600×900의 #scene 안)에서 보냄. 양수가 축소
const wheel = (dy, x = 800, y = 450) => send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: dy });
const st = () => ev("(() => { const s = fpv.state(); return { view: s.view, dist: s.dist, d0: s.d0, zoom: s.zoom, yaw: s.yaw, pitch: s.pitch, term: s.term, selected: s.selected, flying: s.flying, pop: s.pop }; })()");
// 전환(0.6초)이나 날아가기가 끝날 때까지 기다림
async function settled() {
  for (let i = 0; i < 80; i++) { const s = await st(); if ((s.view === 1 || s.view === 3) && !s.flying) return s; await sleep(50); }
  throw new Error("전환이 끝나지 않음");
}
async function drag(x0, y0, dx, dy, steps = 10) {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0, y: y0 });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i++) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0 + dx * i / steps, y: y0 + dy * i / steps, button: "left", buttons: 1 }); await sleep(16); }
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x0 + dx, y: y0 + dy, button: "left", buttons: 0, clickCount: 1 });
  await sleep(100);
}
// 화면에서 실제로 누를 수 있는(맨 위에 그려진) 요소의 가운데. sel에 맞는 요소 가운데 첫째
const hitOf = (sel) => ev(`(() => { for (const el of document.querySelectorAll(${JSON.stringify(sel)})) {
  if (el.style.visibility === 'hidden') continue;
  const b = el.getBoundingClientRect(), x = Math.round(b.left + b.width / 2), y = Math.round(b.top + b.height / 2);
  if (b.width && x > 0 && x < innerWidth && y > 0 && y < innerHeight) { const t = document.elementFromPoint(x, y); if (t && (t === el || el.contains(t))) return { x, y, id: (el.closest('[data-id]') || { dataset: {} }).dataset.id || null }; } }
  return null; })()`);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const errors = [], info = {};

if (mode === "input") {
  // 1. 앞과 오른쪽 사이(yaw 45)에서 오른쪽 무리의 카드를 실제 마우스로 누르면 그 카드가 펼쳐지고 시점은 그대로인지 (다듬기-1 C)
  for (const term of ["embedding", "prompt"]) {
    await open(`?h=llm-app&t=${term}&yaw=45`);
    const c = await ev(`(() => {
      for (const el of document.querySelectorAll('.card[data-dir="right"]:not(.far)')) {
        const b = el.getBoundingClientRect(), x = Math.round(b.left + b.width / 2), y = Math.round(b.top + b.height / 2);
        if (x > 0 && x < innerWidth && y > 0 && y < innerHeight && (document.elementFromPoint(x, y) || document.body).closest('.card') === el)
          return { id: el.dataset.id, x, y };
      }
      return null; })()`);
    if (!c) { errors.push(`${term}: yaw 45에서 누를 수 있는 오른쪽 카드가 없음`); continue; }
    await mouseClick(c.x, c.y);
    await sleep(700);
    const s = await ev("fpv.state()");
    info[term] = { card: c.id, selected: s.selected, yaw: s.yaw };
    if (s.selected !== c.id || Math.abs(s.yaw - 45) > 0.01 || s.term !== term)
      errors.push(`${term}: yaw 45에서 오른쪽 카드 ${c.id}를 마우스로 누르면 펼쳐지고 시점은 그대로여야 함 (펼친 카드 ${s.selected}, yaw ${s.yaw.toFixed(1)})`);
  }
  // 2. 뒤를 보다가 Tab으로 카드에 초점을 옮기면 그 카드의 방향으로 도는지 (Tab의 첫 초점은 앞 무리의 첫 카드)
  await open("?h=llm-app&t=embedding&yaw=180");
  await key("Tab", "Tab", 9);
  await sleep(800);
  const f = await ev(`(() => { const c = document.activeElement && document.activeElement.closest('.card[data-dir]'), s = fpv.state();
    return { dir: c && c.dataset.dir, yaw: s.yaw, pitch: s.pitch }; })()`);
  const want = { front: 0, right: 90, back: 180, left: -90 }[f.dir];
  info.tab = f;
  if (want === undefined || Math.abs(((f.yaw - want) % 360 + 540) % 360 - 180) > 0.5)
    errors.push(`Tab으로 카드에 초점을 옮기면 그 방향으로 돌아야 함 (초점 ${f.dir}, yaw ${f.yaw.toFixed(1)})`);
  // 3. 「보는 방향」 칸(aria-live)은 바뀔 때만 다시 씀: 앞을 보며 화살표 키로 두 번 돌리는 동안(yaw 0 → 30, 여전히 앞) 한 번도 안 바뀜
  await open("?h=llm-app&t=embedding");
  await ev(`window.__fc = 0; new MutationObserver((m) => { window.__fc += m.length; }).observe(document.getElementById('facing'), { childList: true, characterData: true, subtree: true }); 0`);
  await key("ArrowRight", "ArrowRight", 39); await sleep(200); await key("ArrowRight", "ArrowRight", 39); await sleep(800);
  const fc = await ev("window.__fc");
  info.facingWrites = fc;
  if (fc) errors.push(`보는 방향이 그대로인데 「보는 방향」 칸을 ${fc}번 다시 씀`);
  // 4. 2.5배에서 화살표 한 번은 15 / 2.5 = 6도, 오른쪽으로 100px drag는 -100 × 0.15 / 2.5 = -6도 (다듬기-1 E)
  await open("?h=llm-app&t=embedding&zoom=2.5");
  const y0 = (await ev("fpv.state()")).yaw;
  await key("ArrowRight", "ArrowRight", 39); await sleep(100);
  const y1 = (await ev("fpv.state()")).yaw;
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 300, y: 450 });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 300, y: 450, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 10; i++) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 300 + i * 10, y: 450, button: "left", buttons: 1 }); await sleep(16); }
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 400, y: 450, button: "left", buttons: 0, clickCount: 1 });
  await sleep(100);
  const y2 = (await ev("fpv.state()")).yaw;
  info.zoomTurn = { arrow: +(y1 - y0).toFixed(2), drag: +(y2 - y1).toFixed(2) };
  if (Math.abs(y1 - y0 - 6) > 0.01) errors.push(`2.5배에서 화살표 한 번에 ${(y1 - y0).toFixed(2)}도 돎 (예상 6도)`);
  if (Math.abs(y2 - y1 + 6) > 0.01) errors.push(`2.5배에서 100px drag에 ${(y2 - y1).toFixed(2)}도 돎 (예상 -6도)`);
  // 5. 「더 보기」, 「다음 쪽」, 「접기」를 키보드(Enter)로 누르면 초점이 새로 만든 같은 종류의 단추로, 없으면 그 방향의 첫 카드로 감
  const crowd = await ev(`(() => { for (const id of fpv.terms()) { const n = fpv.neighbors(id);
    for (const k of Object.keys(n)) if (n[k].length > 13) return { id, dir: k }; } return null; })()`);
  if (!crowd) errors.push("한 방향에 14장 이상인 용어가 없어 「다음 쪽」 초점 검사를 못 함");
  else {
    const yawOf = { front: 0, right: 90, back: 180, left: -90, up: 0, down: 0 }[crowd.dir], pitchOf = { up: 89, down: -89 }[crowd.dir] || 0;
    await open(`?h=llm-app&t=${encodeURIComponent(crowd.id)}&yaw=${yawOf}&pitch=${pitchOf}`);
    await key("Tab", "Tab", 9);                             // 키보드로 조작 중임을 browser에 알림 (:focus-visible)
    const press = async (nav) => {
      const ok = await ev(`(() => { const b = document.querySelector('.card.more[data-dir="${crowd.dir}"] [data-nav="${nav}"]');
        if (!b) return false; b.focus(); return true; })()`);
      if (!ok) return null;
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await sleep(250);
      return ev(`(() => { const a = document.activeElement, c = a && a.closest('.card');
        return { nav: a && a.dataset.nav || null, id: c && c.dataset.id || null, dir: c && c.dataset.dir || null }; })()`);
    };
    const firstOf = () => ev(`(document.querySelector('.card[data-id][data-dir="${crowd.dir}"]:not(.far)') || { dataset: {} }).dataset.id || null`);
    const m = await press("more"), f1 = await firstOf();
    const n = await press("next");
    const f = await press("fold"), f2 = await firstOf();
    info.navFocus = { term: crowd.id, dir: crowd.dir, more: m, next: n, fold: f };
    if (!m || m.id !== f1 || m.dir !== crowd.dir) errors.push(`「더 보기」를 Enter로 누르면 그 방향의 첫 카드로 초점이 가야 함 (${JSON.stringify(m)})`);
    if (!n || n.nav !== "next") errors.push(`「다음 쪽」을 Enter로 누르면 새 「다음 쪽」 단추로 초점이 가야 함 (${JSON.stringify(n)})`);
    if (!f || f.id !== f2 || f.dir !== crowd.dir) errors.push(`「접기」를 Enter로 누르면 그 방향의 첫 카드로 초점이 가야 함 (${JSON.stringify(f)})`);
  }
  // ── 3인칭 (개관-4, README 「개관-4 기준」 번호) ──
  const T3 = {};
  const fail = (n, msg) => errors.push(`3인칭 ${n}번: ${msg}`);
  // 1번 휠: 1.21배에서 축소 두 칸 → 1배. 이어지는 휠(0.3초 안)은 버림. 쉰 뒤 한 칸 → in을 거쳐 3. 바뀐 직후 이어지는 휠은 버림. 쉰 뒤 한 칸 → d0 × 1.1
  // 다른 검사와 함께 돌아 화면 그리기가 느려지면, 보낸 휠이 페이지에 0.3초 넘게 벌어져 닿아 휠 쉼이 진짜로 끝나 버림.
  // 그런 시도(실패했고 페이지가 받은 간격이 0.3초 이상)는 검사 환경 탓이라 3번까지 다시 함. 간격이 모두 짧은데 실패하면 페이지 문제
  let s, wheelTry = 0;
  for (;;) {
  wheelTry++;
  const errs = [], fail1 = (msg) => errs.push(msg);
  await open("?h=llm-app&t=embedding");
  // 페이지가 받은 휠 사이 간격을 적어 둠(간격 ms와 그때 view를 차례로): 실패할 때 검사 쪽 시간(CDP가 늦게 닿음) 탓인지 가릴 수 있게
  await ev(`window.__wg = []; window.__wt = 0; addEventListener('wheel', () => { const t = performance.now(); if (window.__wt) __wg.push(Math.round(t - __wt)); __wt = t;
    __wg.push(typeof fpv.state().view === 'string' ? fpv.state().view : 'v' + fpv.state().view); }, { capture: true }); 0`);
  const maxGap = (a) => Math.max(0, ...a.filter((g) => typeof g === "number"));
  await ev("fpv.zoom(1.21); 0"); await sleep(400);
  await wheel(100); await sleep(80); await wheel(100); await sleep(120);
  for (let i = 0; i < 4; i++) { await wheel(100); await sleep(100); }
  await sleep(400);                                         // 배율 animation이 끝나고 휠이 0.3초 넘게 끊김
  s = await st();
  T3.wheelTo1 = { view: s.view, zoom: +s.zoom.toFixed(3) };
  if (s.view !== 1 || !near(s.zoom, 1, 0.005)) fail1(`1.21배에서 축소 두 칸과 이어지는 휠 뒤에 1인칭 1배여야 함 (view ${s.view}, 배율 ${s.zoom})`);
  const front = await ev("__wg.slice()");                  // 앞부분(1.21배 → 1배와 이어지는 휠)의 간격
  await wheel(100); await sleep(100);
  const mid = await st();
  // 전환 중과 바뀐 직후의 휠. 0.1초 간격을 뜻하지만, headless Edge는 3인칭 화면 그리기가 느려 CDP 휠이 페이지에 180~350ms 간격으로
  // 닿는 때가 있음(0.3초 휠 쉼이 진짜로 끝나 버림). 그래서 기다리지 않고 이어 보내, 페이지가 받는 간격이 0.3초보다 짧게 함
  const tEnd = Date.now() + 1300;
  while (Date.now() < tEnd) await wheel(100);
  s = await settled(); await sleep(400);
  s = await st();
  const gaps = (await ev("__wg")).slice(front.length);
  // 앞부분의 가장 긴 간격과, 3인칭 전환을 일으킨 휠(그 앞의 일부러 쉰 간격과 그 휠의 view 두 칸은 뺌) 뒤로 페이지가 받은 가장 긴 간격(ms)
  T3.wheelTo3 = { mid: mid.view, end: s.view, distRatio: +(s.dist / s.d0).toFixed(4), maxGapFront: maxGap(front), maxGapAfter: maxGap(gaps.slice(2)) };
  const seen = gaps.filter((g) => typeof g === "string");
  if (mid.view !== "in") fail1(`쉰 뒤 축소 한 칸이면 전환(in)이 시작되어야 함 (${mid.view})`);
  if (s.view !== 3) fail1(`쉰 뒤 축소 한 칸이면 3인칭이 되어야 함 (${s.view}, 거친 상태 ${[...new Set(seen)].join(" ")})`);
  if (!near(s.dist / s.d0, 1, 1e-3)) fail1(`3인칭으로 바뀐 직후 이어지는 휠은 거리를 바꾸지 않아야 함 (d / d0 ${(s.dist / s.d0).toFixed(3)}, 페이지가 받은 가장 긴 휠 간격 ${T3.wheelTo3.maxGapAfter}ms)`);
  await wheel(100); await sleep(150);
  s = await st();
  T3.wheelStep = +(s.dist / s.d0).toFixed(4);
  if (!near(s.dist / s.d0, 1.1, 1e-3)) fail1(`3인칭에서 쉰 뒤 축소 한 칸이면 d0 × 1.1이어야 함 (${(s.dist / s.d0).toFixed(3)})`);
  T3.wheelTry = wheelTry;
  const slow = Math.max(T3.wheelTo3.maxGapFront, T3.wheelTo3.maxGapAfter) >= 300;
  if (!errs.length || !slow || wheelTry >= 3) {
    for (const m of errs) fail(1, m + (slow ? ` [${wheelTry}번 시도 모두 휠 간격이 0.3초를 넘음: 검사 환경 탓일 수 있음]` : ""));
    break;
  }
  }
  // 8번: 축소 휠을 많이 보내면 1.5·d0, 확대 휠을 많이 보내면 0.5·d0에서 멈추고 3인칭 그대로
  for (let i = 0; i < 12; i++) { await wheel(100); await sleep(40); }
  await sleep(150); const sMax = await st();
  for (let i = 0; i < 25; i++) { await wheel(-100); await sleep(40); }
  await sleep(150); const sMin = await st();
  T3.wheelRange = { max: +(sMax.dist / sMax.d0).toFixed(4), min: +(sMin.dist / sMin.d0).toFixed(4), view: sMin.view };
  if (!near(sMax.dist / sMax.d0, 1.5, 1e-3)) fail(8, `축소 휠을 많이 보내면 1.5·d0에서 멈춰야 함 (${(sMax.dist / sMax.d0).toFixed(3)})`);
  if (!near(sMin.dist / sMin.d0, 0.5, 1e-3) || sMin.view !== 3) fail(8, `확대 휠을 많이 보내면 0.5·d0에서 멈추고 3인칭 그대로여야 함 (${(sMin.dist / sMin.d0).toFixed(3)}, view ${sMin.view})`);

  // 9번 실제 클릭 (3인칭 pitch -28). 이웃이 위, 앞, 오른쪽에 모두 있는 용어로 함
  const t9 = await ev(`(() => { for (const id of fpv.terms()) { const n = fpv.neighbors(id);
    if (n.up.length && n.front.length && n.right.length && n.front.length <= 5 && n.right.length <= 5) return id; } return null; })()`);
  T3.click = { term: t9 };
  const open3 = async (q) => { await open(q); s = await settled(); return s; };
  // 가운데 카드 → 3인칭 그대로 정의 팝업 (다듬기-3에서 바꿈. 개관-4에서는 1인칭으로 돌아갔음). 팝업의 「닫기」와 이름 줄로 닫혀 3인칭 그대로
  s = await open3(`?h=llm-app&t=${encodeURIComponent(t9)}&view=3`);
  if (s.view !== 3 || !near(s.pitch, -28, 0.01)) fail(9, `&view=3으로 열면 3인칭 pitch -28이어야 함 (view ${s.view}, pitch ${s.pitch})`);
  let c = await hitOf('.card.center[data-dir="center"] button');
  if (!c) fail(9, "누를 수 있는 가운데 카드가 없음");
  else {
    const popSt = async () => { const p = await st(); return { view: p.view, term: p.term, pop: p.pop, hidden: await ev("document.getElementById('pop').hidden"), dist: +(p.dist / p.d0).toFixed(4) }; };
    await mouseClick(c.x, c.y); await sleep(400);
    T3.click.center = await popSt();
    if (T3.click.center.view !== 3 || T3.click.center.term !== t9 || !T3.click.center.pop || T3.click.center.hidden)
      fail(9, `가운데 카드를 누르면 3인칭 그대로 정의 팝업이 열려야 함 (${JSON.stringify(T3.click.center)})`);
    for (const [k, sel, name] of [["close", "#pop .top .x", "「닫기」"], ["name", "#pop .top .nm", "팝업의 이름 줄"]]) {
      if (k === "name") { c = await hitOf('.card.center[data-dir="center"] button'); if (c) { await mouseClick(c.x, c.y); await sleep(400); } }
      const b = await hitOf(sel);
      if (!b) { fail(9, `정의 팝업에서 ${name}을 누를 수 없음`); continue; }
      await mouseClick(b.x, b.y); await sleep(400);
      T3.click[k] = await popSt();
      if (T3.click[k].view !== 3 || T3.click[k].pop || !T3.click[k].hidden || T3.click[k].dist !== 1)
        fail(9, `${name}을 누르면 팝업이 닫히고 3인칭 d0 그대로여야 함 (${JSON.stringify(T3.click[k])})`);
    }
  }
  // 바로 이웃 카드(앞, 오른쪽, 위) → 1인칭, 같은 용어, 그 카드가 펼쳐짐. 위 카드면 pitch 89
  for (const dir of ["front", "right", "up"]) {
    await open3(`?h=llm-app&t=${encodeURIComponent(t9)}&view=3`);
    c = await hitOf(`.card[data-dir="${dir}"][data-id]:not(.far):not(.more):not(.center) button`);
    if (!c) { fail(9, `${dir} 무리에 누를 수 있는 카드가 없음`); continue; }
    await mouseClick(c.x, c.y); await sleep(100); s = await settled();
    T3.click[dir] = { card: c.id, view: s.view, term: s.term, selected: s.selected, pitch: +s.pitch.toFixed(2) };
    if (s.view !== 1 || s.term !== t9 || s.selected !== c.id) fail(9, `${dir} 카드 ${c.id}를 누르면 같은 용어의 1인칭에서 그 카드가 펼쳐져야 함 (${JSON.stringify(T3.click[dir])})`);
    if (dir === "up" && !near(s.pitch, 89, 0.01)) fail(9, `위 카드를 누르면 pitch 89여야 함 (${s.pitch})`);
  }
  // 카드가 많은 용어의 「더 보기」 → 3인칭 그대로
  if (crowd) {
    await open3(`?h=llm-app&t=${encodeURIComponent(crowd.id)}&view=3`);
    c = await hitOf(`.card.more [data-nav="more"]`);
    if (!c) fail(9, `${crowd.id}에서 누를 수 있는 「더 보기」가 없음`);
    else {
      await mouseClick(c.x, c.y); await sleep(300); s = await st();
      const opened = await ev(`!!document.querySelector('.card.more [data-nav="fold"], .card.more [data-nav="next"]')`);
      T3.click.more = { term: crowd.id, view: s.view, opened };
      if (s.view !== 3 || s.term !== crowd.id || !opened) fail(9, `「더 보기」를 누르면 3인칭 그대로 쪽만 펼쳐져야 함 (${JSON.stringify(T3.click.more)})`);
    }
  }

  // 13번: 2.5배에서 한글 입력 상태의 V(ㅍ) → 3인칭, 배율 1. Ctrl+V로는 바뀌지 않음
  await open("?h=llm-app&t=embedding");
  await ev("fpv.zoom(2.5); 0"); await sleep(500);
  await keyEv({ ...KEY_V, modifiers: 2 }); await sleep(300);
  const sCtrl = await st();
  await keyEv(KEY_HV); s = await settled();
  T3.keyV = { ctrlV: sCtrl.view, view: s.view, zoom: s.zoom };
  if (sCtrl.view !== 1) fail(13, `Ctrl+V로 시점이 바뀌면 안 됨 (${sCtrl.view})`);
  if (s.view !== 3 || !near(s.zoom, 1, 1e-3)) fail(13, `2.5배에서 ㅍ(KeyV)을 누르면 3인칭, 배율 1이어야 함 (view ${s.view}, 배율 ${s.zoom})`);

  // 14번 실제 Esc
  const helpOpen = () => ev("(() => { const b = document.getElementById('helpBox'); if (b.hidden) document.getElementById('helpBtn').click(); return !b.hidden; })()");
  const helpHidden = () => ev("document.getElementById('helpBox').hidden");
  T3.esc = {};
  // 1인칭: 카드를 펼치고 「?」 상자를 연 뒤 Esc → 상자만 닫힘
  await open("?h=llm-app&t=embedding");
  c = await hitOf('.card[data-dir="front"][data-id]:not(.far):not(.more) button');
  if (c) { await mouseClick(c.x, c.y); await sleep(500); }
  const sel0 = (await st()).selected;
  await helpOpen(); await keyEv(KEY_ESC); await sleep(200);
  s = await st();
  T3.esc.first = { selectedBefore: sel0, selectedAfter: s.selected, boxClosed: await helpHidden() };
  if (!sel0) fail(14, "1인칭에서 카드를 펼치지 못해 Esc 검사를 못 함");
  else if (!T3.esc.first.boxClosed || s.selected !== sel0) fail(14, `1인칭에서 「?」 상자가 열려 있으면 Esc는 상자만 닫고 펼친 카드는 그대로여야 함 (${JSON.stringify(T3.esc.first)})`);
  // 찾기 칸에 글자를 넣고 초점을 둔 채 상자를 연 뒤 Esc → 상자만 닫히고 글자 그대로
  await ev("document.getElementById('q').focus(); 0");
  await send("Input.insertText", { text: "embed" }); await sleep(150);
  await helpOpen(); await ev("document.getElementById('q').focus(); 0");
  await keyEv(KEY_ESC); await sleep(200);
  T3.esc.search = { value: await ev("document.getElementById('q').value"), boxClosed: await helpHidden() };
  if (!T3.esc.search.boxClosed || T3.esc.search.value !== "embed") fail(14, `찾기 칸에서 「?」 상자가 열려 있으면 Esc는 상자만 닫고 글자는 그대로여야 함 (${JSON.stringify(T3.esc.search)})`);
  // 3인칭: 상자를 연 뒤 Esc → 상자만 닫히고 3인칭 그대로. 상자 없이 Esc → 같은 용어의 1인칭
  await open3("?h=llm-app&t=embedding&view=3");
  await helpOpen(); await keyEv(KEY_ESC); await sleep(300);
  s = await st();
  T3.esc.third = { view: s.view, boxClosed: await helpHidden() };
  if (!T3.esc.third.boxClosed || s.view !== 3) fail(14, `3인칭에서 「?」 상자가 열려 있으면 Esc는 상자만 닫고 3인칭 그대로여야 함 (${JSON.stringify(T3.esc.third)})`);
  // 정의 팝업 (다듬기-3): 열려 있으면 Esc는 팝업만 닫고 3인칭 그대로
  c = await hitOf('.card.center[data-dir="center"] button');
  if (c) { await mouseClick(c.x, c.y); await sleep(400); }
  const popBefore = (await st()).pop;
  await keyEv(KEY_ESC); await sleep(400);
  s = await st();
  T3.esc.pop = { before: popBefore, after: s.pop, view: s.view };
  if (!popBefore || s.pop || s.view !== 3) fail(14, `3인칭에서 정의 팝업이 열려 있으면 Esc는 팝업만 닫고 3인칭 그대로여야 함 (${JSON.stringify(T3.esc.pop)})`);
  await keyEv(KEY_ESC); s = await settled();
  T3.esc.exit = { view: s.view, term: s.term };
  if (s.view !== 1 || s.term !== "embedding") fail(14, `3인칭에서 Esc면 같은 용어의 1인칭이어야 함 (${JSON.stringify(T3.esc.exit)})`);

  // 15번: 1배에서 - 키 자동 반복 → 1인칭 그대로. 자동 반복 없이 한 번 → 3인칭
  await open("?h=llm-app&t=embedding");
  for (let i = 0; i < 6; i++) { await send("Input.dispatchKeyEvent", { type: "keyDown", ...KEY_MINUS, autoRepeat: true }); await sleep(40); }
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "-", code: "Minus", windowsVirtualKeyCode: 189 }); await sleep(300);
  const sRep = await st();
  await keyEv(KEY_MINUS); s = await settled();
  T3.minus = { repeat: sRep.view, once: s.view };
  if (sRep.view !== 1) fail(15, `- 키 자동 반복으로 3인칭이 되면 안 됨 (${sRep.view})`);
  if (s.view !== 3) fail(15, `1배에서 - 키를 한 번 누르면 3인칭이어야 함 (${s.view})`);

  // 3인칭 실제 drag (빈 곳에서): 오른쪽 100px → yaw +25, 아래 100px → pitch -25, 끝까지 끌어도 ±80
  await open3("?h=llm-app&t=embedding&view=3");
  const empty = await ev(`(() => { for (let y = 160; y < innerHeight - 160; y += 20) for (let x = 120; x < innerWidth - 120; x += 20) {
    const t = document.elementFromPoint(x, y); if (t && t.closest('#scene') && !t.closest('.card, button')) {
      const t2 = document.elementFromPoint(x + 100, y + 100); if (t2 && t2.closest('#scene')) return { x, y }; } } return null; })()`);
  if (!empty) fail("drag", "3인칭에서 drag를 시작할 빈 곳이 없음");
  else {
    const a = await st();
    await drag(empty.x, empty.y, 100, 0); const b = await st();
    await drag(empty.x, empty.y, 0, 100); const d = await st();
    for (let i = 0; i < 3; i++) await drag(400, 150, 0, 600, 20);
    const lo = await st();
    for (let i = 0; i < 6; i++) await drag(400, 750, 0, -600, 20);
    const hi = await st();
    T3.drag = { yaw: +(b.yaw - a.yaw).toFixed(2), pitch: +(d.pitch - b.pitch).toFixed(2), low: lo.pitch, high: hi.pitch, view: hi.view };
    if (!near(b.yaw - a.yaw, 25, 0.5)) fail("drag", `3인칭에서 오른쪽 100px drag면 yaw +25여야 함 (${(b.yaw - a.yaw).toFixed(2)})`);
    if (!near(d.pitch - b.pitch, -25, 0.5)) fail("drag", `3인칭에서 아래 100px drag면 pitch -25여야 함 (${(d.pitch - b.pitch).toFixed(2)})`);
    if (!near(lo.pitch, -80, 0.01) || !near(hi.pitch, 80, 0.01)) fail("drag", `3인칭 pitch는 -80~80에서 멈춰야 함 (아래로 끝까지 ${lo.pitch}, 위로 끝까지 ${hi.pitch})`);
    if (hi.view !== 3) fail("drag", `drag 뒤에도 3인칭이어야 함 (${hi.view})`);
  }

  // 전환 중 입력 막기: V를 누르고 0.1초 안에 V와 휠을 또 보내도 전환은 한 번
  await open("?h=llm-app&t=embedding");
  await keyEv(KEY_V); await sleep(50); await keyEv(KEY_V); await wheel(100); await sleep(40); await wheel(-100);
  s = await settled(); await sleep(200); s = await st();
  T3.busy = { view: s.view, distRatio: s.d0 ? +(s.dist / s.d0).toFixed(4) : null };
  if (s.view !== 3 || !near(s.dist / s.d0, 1, 1e-3)) fail("전환 중", `V를 누르고 0.1초 안의 V와 휠은 버려 3인칭 d0에 도착해야 함 (${JSON.stringify(T3.busy)})`);
  info.third = T3;
  done({ kind: "input", motion: "켜짐", info, errors });
}

if (mode === "layout") {
  // 크기마다: 선 범례와 2D 지도를 처음부터 접는지, 아래 상자(접힘, 펼침)와 지도, 범례가 서로 덮지 않는지, 위 막대 높이와 한 줄인지
  // 900×700은 「900px 이상이면 위 막대가 한 줄」 규칙의 경계라 가장 빠듯함
  const SIZES = [[1600, 900], [1280, 720], [1000, 700], [900, 700], [800, 600]];
  const FACING = ["3인칭: 지금 용어를 밖에서 봄", "한 번 더 축소하면 3인칭", "보는 방향: 앞 (다음 개념)", "보는 방향: 오른쪽 (관련)", "보는 방향: 뒤 (선행 개념)", "보는 방향: 왼쪽 (형제)"];
  const shot = async (name) => { if (shotDir) writeFileSync(join(shotDir, name), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).result.data, "base64")); };
  const boxes = `(() => { const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const row = [...document.querySelectorAll('#bar .row > *')].filter((e) => e.offsetParent && getComputedStyle(e).position !== 'absolute').map((e) => e.getBoundingClientRect());
    const bar = document.getElementById('bar').getBoundingClientRect();
    return { hud: r('hud'), map: r('map'), legend: r('legend'), list: { t: parseFloat(getComputedStyle(document.getElementById('list')).top) }, bar: { t: bar.top, b: bar.bottom, h: bar.height, r: bar.right },
      rowTop: Math.min(...row.map((b) => b.top)), rowBottom: Math.max(...row.map((b) => b.bottom)), rowLines: new Set(row.map((b) => Math.round(b.top / 12))).size,
      rowRight: Math.max(...row.map((b) => b.right)), mapOpen: !document.getElementById('map').classList.contains('closed'),
      legendOpen: !document.getElementById('legend').classList.contains('closed') }; })()`;
  const hit = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
  for (const [w, h] of SIZES) {
    const tag = `${w}×${h}`;
    await size(w, h);
    await open("?h=llm-app&t=prompt");
    let o = await ev(boxes);
    const fold = w < 1100 || h < 760;
    if (o.mapOpen === fold || o.legendOpen === fold) errors.push(`${tag}: 2D 지도와 선 범례가 처음에 ${fold ? "접혀" : "펼쳐져"} 있어야 함 (지도 ${o.mapOpen}, 범례 ${o.legendOpen})`);
    const rowH = o.rowBottom - o.rowTop;
    info[tag] = { bar: Math.round(o.bar.h), row: Math.round(rowH), free: Math.round(o.bar.r - 16 - o.rowRight) };
    if (w >= 900 && rowH > 34) errors.push(`${tag}: 폭 900px 이상인데 위 막대가 한 줄이 아님 (높이 ${rowH.toFixed(0)}px)`);
    if (o.bar.h > 104) errors.push(`${tag}: 위 막대 높이 ${o.bar.h.toFixed(0)}px (104px 이하여야 함)`);
    // 「보는 방향」 칸에 가장 긴 문장을 넣어도 900px 이상이면 위 막대가 한 줄이고 남는 폭 ≥ 0, 「3인칭」 단추가 같은 줄에 있는지 (개관-4)
    if (w >= 900) {
      const fit = await ev(`(() => { const f = document.getElementById('facing'), keep = f.textContent, out = [];
        for (const t of ${JSON.stringify(FACING)}) { f.textContent = t;
          const row = [...document.querySelectorAll('#bar .row > *')].filter((e) => e.offsetParent && getComputedStyle(e).position !== 'absolute').map((e) => e.getBoundingClientRect());
          const top = Math.min(...row.map((b) => b.top)), bottom = Math.max(...row.map((b) => b.bottom)), right = Math.max(...row.map((b) => b.right));
          const vb = document.getElementById('viewBtn').getBoundingClientRect();
          out.push({ t, h: bottom - top, free: document.getElementById('bar').getBoundingClientRect().right - 16 - right, vbTop: vb.top - top, vbShown: !!vb.width }); }
        f.textContent = keep; return out; })()`);
      info[tag].freeLongest = Math.round(Math.min(...fit.map((x) => x.free)));
      for (const x of fit) {
        if (x.h > 34 || x.free < 0) errors.push(`${tag}: 「${x.t}」를 넣으면 위 막대가 한 줄에 들지 않음 (높이 ${x.h.toFixed(0)}px, 남는 폭 ${x.free.toFixed(0)}px)`);
        if (!x.vbShown || Math.abs(x.vbTop) > 6) errors.push(`${tag}: 「${x.t}」를 넣으면 「3인칭」 단추가 같은 줄에 없음`);
      }
    }
    if (o.list.t < o.bar.b - 1) errors.push(`${tag}: 목록 보기가 위 막대 밑으로 들어감`);
    if (shotDir) writeFileSync(join(shotDir, `${w}x${h}.png`), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
    // 아래 상자 접힘과 펼침, 지도와 범례 펼침과 접힘의 네 가지 조합에서 서로 덮지 않는지
    for (const hudOpen of [false, true]) for (const panels of [false, true]) {
      await ev(`(() => { const want = (on, id, btn) => { if (!document.getElementById(id).classList.contains('closed') !== on) document.getElementById(btn).click(); };
        want(${panels}, 'map', 'mapBtn'); want(${panels}, 'legend', 'legendBtn');
        const hb = document.querySelector('#hud .where'); if (hb.getAttribute('aria-expanded') !== '${hudOpen}') hb.click(); })()`);
      await sleep(120);
      o = await ev(boxes);
      const st = `${tag} 아래 상자 ${hudOpen ? "펼침" : "접힘"}, 지도와 범례 ${panels ? "펼침" : "접힘"}`;
      if (hit(o.hud, o.map)) errors.push(`${st}: 2D 지도가 「현재 내 위치」 상자를 덮음`);
      if (hit(o.hud, o.legend)) errors.push(`${st}: 선 범례가 「현재 내 위치」 상자를 덮음`);
      if (hit(o.map, o.legend)) errors.push(`${st}: 2D 지도와 선 범례가 겹침`);
      for (const k of ["map", "legend"]) if (o[k].t < o.bar.b - 1) errors.push(`${st}: ${k === "map" ? "2D 지도" : "선 범례"}가 위 막대 밑으로 들어감`);
      if (shotDir && hudOpen && panels) writeFileSync(join(shotDir, `${w}x${h}-open.png`), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
    }
    // 3인칭으로 열기 (개관-4): view 3, 거리 d0, 위 막대 높이와 한 줄
    await open("?h=llm-app&t=prompt&view=3");
    let s = await settled();
    o = await ev(boxes);
    const rh = o.rowBottom - o.rowTop;
    info[tag].d0 = Math.round(s.d0);
    if (s.view !== 3 || !s.d0 || !near(s.dist, s.d0, 0.5)) errors.push(`${tag}: &view=3으로 열면 3인칭 거리 d0여야 함 (view ${s.view}, d ${s.dist}, d0 ${s.d0})`);
    if (o.bar.h > 104) errors.push(`${tag} 3인칭: 위 막대 높이 ${o.bar.h.toFixed(0)}px (104px 이하여야 함)`);
    if (w >= 900 && rh > 34) errors.push(`${tag} 3인칭: 폭 900px 이상인데 위 막대가 한 줄이 아님 (높이 ${rh.toFixed(0)}px)`);
    // 개관-4 기준 3, 4, 5번: 크기마다 용어 459개 × yaw 24곳. d0를 창 크기마다 맞추므로 카드 자리(bound, 다듬기-2에서 무리 이름표 대신)와
    // 글자 크기(small)는 모든 크기에서 0이어야 함.
    // 겹침 비율은 기준(caseMax)이 있는 크기(1600×900, 800×600)만 검사하고 다른 크기는 적기만 함
    const g = await ev("fpv.check3()");
    info[tag].check3 = { d0: Math.round(g.d0), bar: Math.round(g.bar), hud: Math.round(g.hud), terms: g.terms, bound: g.bound, small: g.small,
      overlap: g.overlap, cases: g.cases, casePct: g.casePct, caseMax: g.caseMax, inGroup: g.inGroup, worst: g.worst, worstAt: g.worstAt };
    // 겹침 기준(사용자 결정 A안)은 index.html의 OVERLAP_MAX에 있고 check3()이 caseMax로 돌려줌. 여기에 숫자를 따로 적지 않음
    const needMax = (w === 1600 && h === 900) || (w === 800 && h === 600);
    if (needMax && g.caseMax == null) errors.push(`${tag} 3인칭: 겹침 기준(caseMax)이 없음`);
    if (g.caseMax != null && g.casePct > g.caseMax) errors.push(`${tag} 3인칭: 이웃 카드가 겹친 (용어, yaw) ${g.casePct}%로 기준 ${g.caseMax}%를 넘음 (${(g.overlapAt || []).slice(0, 3).join(" | ")})`);
    if (g.bound) errors.push(`${tag} 3인칭: 바로 이웃 카드나 「더 보기」가 위 막대와 아래 상자 사이를 벗어난 곳 ${g.bound}개 (${(g.errors || []).slice(0, 3).join(" | ")})`);
    if (g.small) errors.push(`${tag} 3인칭: 11px보다 작은 글자 ${g.small}개 (${(g.errors || []).slice(0, 3).join(" | ")})`);
  }
  // 16번: 3인칭 1.2·d0에서 창 크기를 1600×900 ↔ 800×600으로 바꿔도 d / d0가 그대로
  {
    const ratio = async () => { const s = await st(); return { r: +(s.dist / s.d0).toFixed(4), d0: Math.round(s.d0), view: s.view }; };
    await size(1600, 900);
    await open("?h=llm-app&t=prompt&yaw=35&view=3"); await settled();
    await ev("fpv.dist(1.2 * fpv.state().d0); 0"); await sleep(100);
    const a = await ratio();
    await size(800, 600); await sleep(500); const b = await ratio();
    await size(1600, 900); await sleep(500); const c = await ratio();
    info.resize = { "1600×900": a, "800×600": b, back: c };
    for (const [k, x] of [["800×600으로 바꾼 뒤", b], ["1600×900으로 돌아온 뒤", c]])
      if (x.view !== 3 || !near(x.r, 1.2, 1e-3)) errors.push(`3인칭 16번: ${k} d / d0가 1.2여야 함 (${x.r}, view ${x.view})`);
    if (a.d0 === b.d0) errors.push(`3인칭 16번: 창 크기가 바뀌었는데 d0가 그대로 (${a.d0})`);
  }
  // 18번: 사진 폴더를 주면 1600×900과 800×600에서 d0, 가장 가까움, 가장 멂, 전환 중간을 찍음
  if (shotDir) for (const [w, h] of [[1600, 900], [800, 600]]) {
    await size(w, h);
    await open("?h=llm-app&t=prompt&yaw=35&view=3"); await settled();
    await shot(`${w}x${h}-3-d0.png`);
    await ev("fpv.dist(0.5 * fpv.state().d0); 0"); await sleep(200); await shot(`${w}x${h}-3-dmin.png`);
    await ev("fpv.dist(1.5 * fpv.state().d0); 0"); await sleep(200); await shot(`${w}x${h}-3-dmax.png`);
    await ev("fpv.dist(fpv.state().d0); 0"); await sleep(100);
    // 전환 중간: 화면 그리기가 느리면 0.3초 뒤에 찍은 사진이 0.6초 전환이 끝난 뒤에 나옴. 찍은 직후 view가 "out"이 아니면 더 짧은 지연으로 다시 찍음
    let midOk = null;
    for (const delay of [300, 150, 50]) {
      await send("Runtime.evaluate", { expression: "fpv.view(1); 0" }); await sleep(delay); await shot(`${w}x${h}-3-mid-out.png`);
      const v = (await st()).view;
      await settled();
      if (v === "out") { midOk = delay; break; }
      await ev("fpv.view(3)"); await settled(); await ev("fpv.dist(fpv.state().d0); 0"); await sleep(100);
    }
    (info.midShot ||= {})[`${w}×${h}`] = midOk === null ? "전환 중간을 찍지 못함 (세 번 모두 전환이 끝난 뒤에 찍힘)" : `${midOk}ms 뒤에 찍음`;
  }
  await size(1600, 900);
  done({ kind: "layout", motion: "켜짐", info, errors });
}
console.log("모르는 mode: " + mode); process.exit(1);
