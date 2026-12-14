// 자체 검사 실행기: headless Edge를 DevTools protocol(CDP)로 조종함 (보통은 tools/selftest.ps1이 부름)
// 쓰는 법: node tools/selftest.mjs <url> <DevTools port> [mode] [사진 폴더]
//   mode 없음, reduce: ?selftest=1 페이지를 열고 #selftest 결과 JSON을 출력함 (reduce는 움직임 줄이기 설정)
//   input: 실제 마우스와 키보드 입력(Input.dispatchMouseEvent, dispatchKeyEvent)으로 카드 누르기와 Tab 초점을 검사함 (M3.5 정리)
//   layout: 1600×900, 1280×720, 1000×700, 800×600에서 위 막대, 아래 상자, 2D 지도, 선 범례의 자리를 검사함 (M3.5 정리).
//           사진 폴더를 주면 크기마다 화면을 찍어 둠
// 가상 시간(--virtual-time-budget)을 쓰면 requestAnimationFrame이 멈춰 날아가기 animation이 끝나지 않으므로 실제 시간으로 기다림
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const [url, port, mode = "", shotDir] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = list.find((t) => t.type === "page");
    if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
  } catch {}
  await sleep(200);
}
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
const errors = [], info = {};

if (mode === "input") {
  // 1. 앞과 오른쪽 사이(yaw 45)에서 오른쪽 무리의 카드를 실제 마우스로 누르면 그 카드가 펼쳐지고 시점은 그대로인지 (M3.5 정리 C)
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
  // 4. 2.5배에서 화살표 한 번은 15 / 2.5 = 6도, 오른쪽으로 100px drag는 -100 × 0.15 / 2.5 = -6도 (M3.5 정리 E)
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
  done({ kind: "input", motion: "켜짐", info, errors });
}

if (mode === "layout") {
  // 크기마다: 선 범례와 2D 지도를 처음부터 접는지, 아래 상자(접힘, 펼침)와 지도, 범례가 서로 덮지 않는지, 위 막대 높이와 한 줄인지
  const SIZES = [[1600, 900], [1280, 720], [1000, 700], [800, 600]];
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
    if (w >= 900 && o.bar.r - 16 - o.rowRight < 120) errors.push(`${tag}: 위 막대에 단추 하나 더 들어갈 자리(120px)가 없음 (${(o.bar.r - 16 - o.rowRight).toFixed(0)}px)`);
    if (o.bar.h > 104) errors.push(`${tag}: 위 막대 높이 ${o.bar.h.toFixed(0)}px (104px 이하여야 함)`);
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
  }
  await size(1600, 900);
  done({ kind: "layout", motion: "켜짐", info, errors });
}
console.log("모르는 mode: " + mode); process.exit(1);
