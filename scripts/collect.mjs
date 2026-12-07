// 매거진 후보 작품을 모아 data/candidates.json 으로 저장한다.
// 그림 고르기와 설명 쓰기는 Claude가 이 파일을 읽고 한다. 이 스크립트는 기계적으로 목록만 모은다.
//
// 출처
//   1. ArtStation: 게임·그림 관련 채널의 인기 신작(trending = 최근 며칠 사이 반응이 좋은 작품)
//   2. 위키미디어 공용: 최근에 '추천 사진'으로 뽑힌 사진과 회화(자유 이용 허락)
//
// 실행: node scripts/collect.mjs

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const poolPath = join(root, "data", "pool.json");
const outPath = join(root, "data", "candidates.json");

// 게임 작업에 쓸 만한 채널. 숫자는 ArtStation 채널 번호.
const CHANNELS = {
  85: "게임 아트",
  81: "환경 컨셉아트",
  74: "캐릭터 디자인",
  125: "비주얼 개발",
  88: "일러스트",
  83: "판타지",
  95: "SF",
  80: "크리처",
  91: "매트 페인팅",
  93: "픽셀·복셀",
  119: "스타일라이즈드",
  90: "조명",
  117: "스케치",
  114: "사실주의 회화",
  118: "정물",
  113: "초상",
  103: "보드·카드 게임 아트",
  104: "책 일러스트",
};

const PER_CHANNEL = 30;
const PAGES = 2;
const COMMONS_COUNT = 80;
const HEADERS = { "User-Agent": "Mozilla/5.0 (personal art magazine)" };

// 이미 매거진에 실은 작품은 후보에서 뺀다.
const pool = existsSync(poolPath) ? JSON.parse(readFileSync(poolPath, "utf8")) : [];
const alreadyUsed = new Set(pool.map((item) => item.id));

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

// ArtStation 목록에는 정사각형 썸네일 주소만 온다.
// 작가가 표지를 따로 올린 작품(covers/images)은 1920px 'large' 가 있고,
// 아닌 작품은 800px 'small_square' 가 가장 크다.
function artstationImages(project) {
  const square = project.small_square_cover_url;
  const large = square.includes("/covers/images/") ? square.replace("/small_square/", "/large/") : square;
  return { thumb: square, image: large };
}

async function collectArtStation() {
  const byId = new Map();
  // 채널마다 인기순 PAGES 쪽까지 받는다. 이미 실은 작품을 빼고도 하루 100점 넘게 고를 후보가 남게 하려는 것이다.
  const jobs = Object.entries(CHANNELS).flatMap(([channelId, channelName]) =>
    Array.from({ length: PAGES }, (_, i) => [channelId, channelName, i + 1]),
  );
  for (const [channelId, channelName, page] of jobs) {
    const url =
      `https://www.artstation.com/api/v2/community/channels/projects.json` +
      `?channel_id=${channelId}&page=${page}&sorting=trending&dimension=all&per_page=${PER_CHANNEL}`;
    let list;
    try {
      list = (await getJson(url)).data;
    } catch (err) {
      console.warn("채널 건너뜀:", channelName, page, err.message);
      continue;
    }
    for (const p of list) {
      const id = "as-" + p.hash_id;
      if (p.hide_as_adult || alreadyUsed.has(id)) continue;
      // 영상·3D 뷰어 위주 작품은 그림 매거진에 맞지 않아 뺀다.
      if (p.icons?.video || p.icons?.model3d || p.icons?.marmoset) continue;
      if (byId.has(id)) {
        byId.get(id).channels.push(channelName);
        continue;
      }
      byId.set(id, {
        id,
        source: "ArtStation",
        title: p.title,
        artist: p.user.full_name,
        artistUrl: `https://www.artstation.com/${p.user.username}`,
        url: p.url,
        ...artstationImages(p),
        channels: [channelName],
      });
    }
  }
  return [...byId.values()];
}

function stripTags(html = "") {
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

async function collectCommons() {
  const url =
    "https://commons.wikimedia.org/w/api.php?action=query&format=json" +
    "&generator=categorymembers&gcmtitle=Category:Featured_pictures_on_Wikimedia_Commons" +
    `&gcmtype=file&gcmsort=timestamp&gcmdir=desc&gcmlimit=${COMMONS_COUNT}` +
    "&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1600" +
    "&iiextmetadatafilter=Artist|ObjectName|ImageDescription|LicenseShortName";
  const pages = Object.values((await getJson(url)).query?.pages ?? {});
  const items = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const id = "wc-" + page.pageid;
    if (alreadyUsed.has(id)) continue;
    const meta = info.extmetadata ?? {};
    items.push({
      id,
      source: "Wikimedia Commons",
      title: stripTags(meta.ObjectName?.value) || page.title.replace(/^File:|\.\w+$/g, ""),
      artist: stripTags(meta.Artist?.value).slice(0, 80) || "작자 미상",
      artistUrl: info.descriptionurl,
      url: info.descriptionurl,
      // 위키미디어는 정해진 크기(500, 960, 1280, 1920px 등)로만 썸네일을 준다.
      thumb: info.thumburl.replace(/\/\d+px-/, "/960px-"),
      image: info.thumburl,
      license: meta.LicenseShortName?.value ?? "",
      description: stripTags(meta.ImageDescription?.value).slice(0, 200),
      channels: ["사진·회화"],
    });
  }
  return items;
}

const [artstation, commons] = await Promise.all([collectArtStation(), collectCommons()]);
const candidates = [...artstation, ...commons];
writeFileSync(outPath, JSON.stringify(candidates, null, 1));
console.log(`후보 ${candidates.length}개 (ArtStation ${artstation.length}, 위키미디어 ${commons.length}) → data/candidates.json`);
