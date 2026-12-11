// 한 우주(M3.4)의 다리 검사: 여러 계층도에 같은 이름으로 나오는 용어 쌍을 data/*.json에서 찾아,
// data/bridges.json의 판정(같은 뜻이면 다리, 이름만 같으면 혼동 주의)과 맞춰 본다.
//
// 쓰는 법: node tools/bridges.mjs     Node 18 이상, 외부 package 없음.
//
// 같은 이름: 원어(en)나 한국 대응어(ko)를 소문자로 바꾸고 띄어쓰기, 백틱, 괄호, 밑줄, 붙임표를 뺀 글자가 같음 (두 글자 이상).
// 별칭(al)은 쓰지 않음. 음차나 다른 용어의 한국어 이름과 겹쳐 뜻이 다른 쌍이 많이 섞이기 때문.
// 판정이 없는 쌍, 더는 이름이 같지 않은 쌍, 없는 용어를 가리키는 쌍이 하나라도 있으면 종료 코드 1로 끝난다.
// extract.mjs로 data/를 새로 뽑은 뒤에 같이 돌림. 새 쌍이 나오면 두 정의를 읽고 bridges.json에 판정을 더함.

import { readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DATA = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "data");
const read = (f) => JSON.parse(readFileSync(join(DATA, f), "utf8"));
export const nameKey = (s) => String(s || "").toLowerCase().replace(/[\s`()_\-]/g, "");

const index = read("index.json");
const terms = new Map();                       // "계층도/id" → 용어
const groups = new Map();                      // 이름 → Set("계층도/id")
for (const h of index) {
  for (const t of read(`${h.name}.json`).terms) {
    const key = `${h.name}/${t.id}`;
    terms.set(key, t);
    for (const k of new Set([t.term.en, t.term.ko].filter(Boolean).map(nameKey))) {
      if (k.length < 2) continue;
      if (!groups.has(k)) groups.set(k, new Set());
      groups.get(k).add(key);
    }
  }
}
// 계층도가 다른 두 용어의 쌍. 한 쌍은 "작은 쪽 | 큰 쪽" 순서로 적음
const pairKey = (a, b) => [a, b].sort().join(" | ");
const found = new Map();
for (const [name, set] of groups) {
  const list = [...set];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    if (list[i].split("/")[0] === list[j].split("/")[0]) continue;
    const k = pairKey(list[i], list[j]);
    if (!found.has(k)) found.set(k, name);
  }
}

const judged = read("bridges.json").pairs;
const problems = [];
const seen = new Set();
for (const p of judged) {
  const k = pairKey(p.a, p.b);
  if (seen.has(k)) problems.push(`판정이 두 번 있음: ${k}`);
  seen.add(k);
  for (const x of [p.a, p.b]) if (!terms.has(x)) problems.push(`없는 용어: ${x}`);
  if (typeof p.same !== "boolean" || !p.why) problems.push(`same(true나 false)이나 why가 없음: ${k}`);
  if (!found.has(k)) problems.push(`더는 이름이 같지 않은 쌍: ${k}`);
}
for (const [k, name] of found) if (!seen.has(k)) problems.push(`판정이 없는 쌍 「${name}」: ${k}`);

const same = judged.filter((p) => p.same).length;
console.log(`이름이 같은 쌍 ${found.size}개, 판정 ${judged.length}개 (같은 뜻 ${same}, 이름만 같음 ${judged.length - same})`);
if (problems.length) {
  problems.forEach((p) => console.log("  - " + p));
  console.log("실패");
  process.exit(1);
}
console.log("통과");
