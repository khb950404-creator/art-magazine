// Claude가 고른 작품(data/picks.json)을 후보 목록에서 찾아 매거진 목록(data/pool.json)에 덧붙인다.
//
// data/picks.json 형식
//   [{ "id": "as-xxxx", "kind": "main" | "stranger", "note": "볼 점 한두 문장",
//      "artist": "(선택) 작가 이름 덮어쓰기", "title": "(선택) 제목 덮어쓰기" }, ...]
//   kind: main = 하트 취향에 맞춘 작품, stranger = 취향 밖에서 일부러 섞은 낯선 작품,
//         reserve = 모아 둔 후보 중 볼 만하지만 고르지 않은 예비 작품(note 없음, 정선 작품을 다 본 뒤에 나온다)
//   순서대로 매거진에 실린다. 페이지는 12장씩 보여주므로 12장마다 낯선 작품이 3~4장 섞이게 줄을 세운다.
//
// 예비 작품 자동 채우기
//   node scripts/add-picks.mjs --reserve-except 2,13,16
//   picks.json 을 다 실은 뒤, 남은 후보 전부를 예비(reserve)로 덧붙인다.
//   쉼표 뒤 숫자는 모음 이미지에서 보고 뺄 후보 번호(선정적, 실존 인물 닮은꼴, 썸네일 깨짐 등)다.
//
// 실행: node scripts/add-picks.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => JSON.parse(readFileSync(join(root, "data", name), "utf8"));

const candidateList = read("candidates.json");
const candidates = new Map(candidateList.map((c) => [c.id, c]));
const picks = read("picks.json");

const flag = process.argv.indexOf("--reserve-except");
if (flag !== -1) {
  const rejected = new Set((process.argv[flag + 1] ?? "").split(",").filter(Boolean).map(Number));
  const picked = new Set(picks.map((p) => p.id));
  candidateList.forEach((c, index) => {
    if (!rejected.has(index) && !picked.has(c.id)) picks.push({ id: c.id, kind: "reserve" });
  });
}
const pool = read("pool.json");
const used = new Set(pool.map((item) => item.id));

// 날짜는 한국 시간 기준의 오늘. 밤 12시 수집분이 그날 날짜로 찍히게 한다.
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
// 같은 날 한 번 더 실으면 새 호를 만들지 않고 그날 호에 덧붙인다.
const latest = pool.reduce((a, b) => (b.issue > (a?.issue ?? 0) ? b : a), null);
const issue = !latest ? 1 : latest.added === today ? latest.issue : latest.issue + 1;

let added = 0;
for (const pick of picks) {
  const found = candidates.get(pick.id);
  if (!found) throw new Error("후보 목록에 없는 작품: " + pick.id);
  if (used.has(pick.id)) continue;
  if (!["main", "stranger", "reserve"].includes(pick.kind)) throw new Error("kind 는 main, stranger, reserve 중 하나: " + pick.id);
  if (pick.kind !== "reserve" && !pick.note) throw new Error("main·stranger 에는 볼 점(note)이 필요해요: " + pick.id);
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
