// Claude가 고른 작품(data/picks.json)을 후보 목록에서 찾아 매거진 목록(data/pool.json)에 덧붙인다.
//
// data/picks.json 형식
//   [{ "id": "as-xxxx", "kind": "main" | "stranger", "note": "볼 점 한두 문장",
//      "artist": "(선택) 작가 이름 덮어쓰기", "title": "(선택) 제목 덮어쓰기" }, ...]
//   kind: main = 하트 취향에 맞춘 작품, stranger = 취향 밖에서 일부러 섞은 낯선 작품
//   순서대로 매거진에 실린다. 페이지는 12장씩 보여주므로 12장마다 낯선 작품이 3~4장 섞이게 줄을 세운다.
//
// 실행: node scripts/add-picks.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => JSON.parse(readFileSync(join(root, "data", name), "utf8"));

const candidates = new Map(read("candidates.json").map((c) => [c.id, c]));
const picks = read("picks.json");
const pool = read("pool.json");
const used = new Set(pool.map((item) => item.id));

// 날짜는 한국 시간 기준의 오늘. 밤 12시 수집분이 그날 날짜로 찍히게 한다.
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
const issue = pool.length ? Math.max(...pool.map((item) => item.issue)) + 1 : 1;

let added = 0;
for (const pick of picks) {
  const found = candidates.get(pick.id);
  if (!found) throw new Error("후보 목록에 없는 작품: " + pick.id);
  if (used.has(pick.id)) continue;
  if (!["main", "stranger"].includes(pick.kind)) throw new Error("kind 는 main 또는 stranger: " + pick.id);
  pool.push({
    id: found.id,
    source: found.source,
    title: pick.title ?? found.title,
    artist: pick.artist ?? found.artist,
    artistUrl: found.artistUrl,
    url: found.url,
    thumb: found.thumb,
    image: found.image,
    license: found.license,
    channels: found.channels,
    kind: pick.kind,
    note: pick.note,
    added: today,
    issue,
  });
  used.add(pick.id);
  added++;
}

writeFileSync(join(root, "data", "pool.json"), JSON.stringify(pool, null, 1));
console.log(`제${issue}호: ${added}점 추가, 전체 ${pool.length}점`);
