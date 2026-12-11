// term-hierarchy의 계층도 HTML에서 데이터와 자동 밑줄 결과를 뽑아 data/*.json으로 저장한다.
//
// 쓰는 법: node tools/extract.mjs [term-hierarchy 경로]
//   경로를 주지 않으면 이 저장소 옆 폴더 ../term-hierarchy를 읽음. Node 18 이상, 외부 package 없음.
//
// 계층도마다 자동 밑줄 규칙이 조금씩 다르다 (oop, network는 한국 대응어만, web-api-backend, llm-app은 원어와 별칭까지).
// 그래서 규칙을 새로 짜지 않고, 페이지 script에서 「선 범례」 주석 앞까지(데이터와 DOM을 쓰지 않는 함수)를 잘라
// Node vm에서 실행한 뒤, 페이지 자신의 defHTML(), notesHTML(), nameHTML()로 결과를 얻는다.
// 검사에 하나라도 걸리면 종료 코드 1로 끝난다.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(process.argv[2] || join(ROOT, "..", "term-hierarchy"));
const OUT = join(ROOT, "data");
const MARKER = "/* ---------- 선 범례 ---------- */";
const PICK = ["SECTIONS", "T", "INC", "COMP", "REL", "secOf", "nameHTML", "defHTML", "notesHTML"];

const git = (args) => {
  try { return execFileSync("git", ["-C", SRC, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return null; }
};
const uniq = (a) => [...new Set(a)];
const goIds = (html) => [...String(html).matchAll(/data-go="([^"]+)"/g)].map((m) => m[1]);

// 페이지 script의 앞부분만 실행해 데이터와 함수를 꺼냄. 계층도 형식이 아니면 null
function loadPage(file) {
  const html = readFileSync(join(SRC, file), "utf8").replace(/\r\n/g, "\n");
  const start = html.indexOf("<script>");
  const end = html.indexOf(MARKER);
  if (start < 0 || end < start || !html.includes("const T = [")) return null;
  // 페이지 script는 전체가 (() => { ... })();로 감싸져 있어서, 잘라 낸 앞부분에서 여는 부분을 뗌
  const code = html.slice(start + "<script>".length, end).replace(/^\s*\(\(\) => \{/, "");
  const ret = PICK.map((n) => `${n}: typeof ${n} === "undefined" ? null : ${n}`).join(", ");
  const page = vm.runInNewContext(`(() => {\n${code}\nreturn { ${ret} };\n})()`, {}, { filename: file });
  const missing = PICK.filter((n) => page[n] === null);
  if (missing.length) throw new Error(`${file}: ${missing.join(", ")}을 찾지 못함`);
  const layout = html.match(/const LAYOUT = (\[[^;\n]*\]);/);
  const title = html.match(/<title>([^<]*)<\/title>/);
  return { html, page, layout: layout ? JSON.parse(layout[1]) : null, title: title ? title[1].trim() : file };
}

// 추출과 따로, 원문에서 T 배열 안의 { id: " 개수를 셈 (추출이 용어를 빠뜨리지 않았는지 대조용)
function countInSource(html) {
  const a = html.indexOf("const T = ["), b = html.indexOf("const INC = [");
  return (html.slice(a, b).match(/\{\s*id:\s*"/g) || []).length;
}

function build(file) {
  const loaded = loadPage(file);
  if (!loaded) return null;
  const { html, page, layout, title } = loaded;
  const { SECTIONS, T, INC, COMP, REL } = page;
  const ids = new Set(T.map((t) => t.id));
  const problems = [];

  // 검사 1, 2: 용어 수가 원문과 같고 id가 겹치지 않음
  const inSource = countInSource(html);
  if (inSource !== T.length) problems.push(`용어 수가 원문 ${inSource}개, 추출 ${T.length}개로 다름`);
  if (ids.size !== T.length) problems.push(`id가 ${T.length - ids.size}개 겹침`);

  // 검사 3: 관계 배열이 가리키는 id가 모두 있음. INC [상위, 하위], COMP [구성 요소, 전체], REL [용어, 용어, 이름표, 주의]
  for (const [name, rows] of [["INC", INC], ["COMP", COMP], ["REL", REL]])
    rows.forEach((r, i) => r.slice(0, 2).forEach((id) => { if (!ids.has(id)) problems.push(`${name}[${i}]의 ${id}가 용어에 없음`); }));

  const terms = T.map((t) => {
    const view = { name: page.nameHTML(t), def: page.defHTML(t), notes: page.notesHTML(t) };
    const def = uniq(goIds(view.def));
    const notes = uniq(goIds(view.notes)).filter((id) => !def.includes(id));
    // 검사 4: 밑줄이 가리키는 id가 모두 있음
    [...def, ...notes].forEach((id) => { if (!ids.has(id)) problems.push(`${t.id}의 밑줄 ${id}가 용어에 없음`); });
    const sec = page.secOf(t);
    return { id: t.id, section: SECTIONS.indexOf(sec) + 1, links: { def, notes }, html: view, term: t };
  });

  // 참고: 서로의 # 정의에 나오는 짝 (정의 점검 목록)
  const defOf = Object.fromEntries(terms.map((t) => [t.id, t.links.def]));
  const cycles = [];
  for (const t of terms) for (const p of t.links.def) if (t.id < p && (defOf[p] || []).includes(t.id)) cycles.push([t.id, p]);

  const commit = git(["rev-parse", "HEAD"]);
  const changed = git(["status", "--porcelain", "--", file]);
  const data = {
    source: {
      repo: "Y1OO5B-Lrnng/term-hierarchy",
      file,
      commit,
      uncommittedChanges: changed === null ? null : changed !== "",
      sha256: createHash("sha256").update(html).digest("hex")
    },
    title,
    sections: SECTIONS,
    layout,
    counts: { terms: T.length, inc: INC.length, comp: COMP.length, rel: REL.length },
    cycles,
    terms,
    inc: INC,
    comp: COMP,
    rel: REL
  };
  return { data, problems };
}

mkdirSync(OUT, { recursive: true });
const files = readdirSync(SRC).filter((f) => f.endsWith(".html") && f !== "index.html").sort();
const index = [];
let failed = false;
console.log(`term-hierarchy: ${SRC}`);
for (const file of files) {
  const built = build(file);
  if (!built) { console.log(`  건너뜀  ${file} (계층도 형식 아님)`); continue; }
  const { data, problems } = built;
  const name = file.replace(/\.html$/, "");
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(data, null, 2) + "\n");
  index.push({ name, file, title: data.title, ...data.counts, commit: data.source.commit });
  const c = data.counts;
  console.log(`  ${problems.length ? "실패" : "통과"}    ${file}: 용어 ${c.terms}, 포함 ${c.inc}, 구성 ${c.comp}, 관련 ${c.rel}, 순환 정의 짝 ${data.cycles.length}`);
  problems.forEach((p) => console.log(`          - ${p}`));
  if (problems.length) failed = true;
}
writeFileSync(join(OUT, "index.json"), JSON.stringify(index, null, 2) + "\n");
console.log(`data/에 ${index.length}개 계층도와 index.json을 씀`);
process.exit(failed ? 1 : 0);
