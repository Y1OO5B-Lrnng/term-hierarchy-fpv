// 자체 검사 실행기: headless Edge를 DevTools protocol로 조종해 ?selftest=1 페이지를 열고, #selftest 결과 JSON을 출력함
// 쓰는 법: node tools/selftest.mjs <url> <DevTools port> [reduce]   (보통은 tools/selftest.ps1이 부름)
// 가상 시간(--virtual-time-budget)을 쓰면 requestAnimationFrame이 멈춰 날아가기 animation이 끝나지 않으므로 실제 시간으로 기다림
const [url, port] = process.argv.slice(2);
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
await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
if (process.argv[4] === "reduce") await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await send("Page.navigate", { url });
for (let i = 0; i < 600; i++) {
  await sleep(500);
  const r = await send("Runtime.evaluate", { expression: "(document.getElementById('selftest')||{}).textContent||''" });
  const v = r.result && r.result.result && r.result.result.value;
  if (v) { console.log(v); process.exit(0); }
}
console.log("TIMEOUT"); process.exit(1);

