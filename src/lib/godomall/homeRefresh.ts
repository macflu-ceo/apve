// 홈 자동 갱신 — 매일 1회: ① 재고·가격 최신화(+품절 비활성) ② 신규 차액 상품 등록 ③ 섹션 재편성
// 카탈로그 API(빠름)로 시세·재고를 받아 우리 Product 와 대사(對査)한다. 무거운 작업이라 서버리스 크론엔 부적합 → 로컬/GitHub Actions 권장.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { fetchCatalog, fetchCatalogByGoodsNos } from "@/lib/godomall/catalog";
import { importGoodsNos, goodsViewUrl } from "@/lib/godomall/import";
import { scrapeProduct } from "@/lib/godomall/scrape";
import { applyMargin, getMarginPercent } from "@/lib/pricing";

const BRANDS: { name: string; tier: number }[] = [
  ...["Gucci","Prada","Celine","Dior","Bottega Veneta","Saint Laurent","Balenciaga","Fendi","Valentino","Givenchy","Burberry","Miu Miu","Loro Piana","Versace","Ferragamo","Moncler","Tom Ford","Alexander McQueen","Max Mara","Chloe","Dolce & Gabbana","Zegna"].map((name) => ({ name, tier: 0 })),
  ...["Jacquemus","Maison Margiela","The Row","Toteme","Khaite","Thom Browne","Off-White","Ami","Acne Studios","Golden Goose","Christian Louboutin","Jimmy Choo","Amina Muaddi","Tod's","Mulberry","MCM","Coach","Tory Burch","Longchamp","Marni","Isabel Marant","Stone Island","C.P. Company","Lemaire"].map((name) => ({ name, tier: 1 })),
];

// 홈 섹션 타이틀 → 카테고리 키워드 (상품명 매칭)
const SECTION_KW: { title: string; kw: string[] }[] = [
  { title: "데일리를 완성하는 가방", kw: ["bag","tote","hobo","shoulder","crossbody","clutch","backpack","pouch","minibag","백","가방","토트","숄더","클러치","백팩"] },
  { title: "발끝부터 다르게, 슈즈", kw: ["shoe","boot","loafer","pump","heel","sneaker","sandal","mule","ballerina","derby","슈즈","부츠","로퍼","스니커","힐","샌들","펌프스"] },
  { title: "간절기, 첫 아우터", kw: ["coat","jacket","blazer","trench","parka","down","outer","bomber","코트","자켓","아우터","트렌치","패딩","블레이저","점퍼"] },
  { title: "매일 입기 좋은 상의", kw: ["shirt","tee","t-shirt","top","blouse","polo","sweatshirt","hoodie","셔츠","티셔츠","탑","블라우스","폴로","맨투맨","후드"] },
  { title: "포인트 아이템", kw: ["belt","scarf","wallet","cap","hat","sunglass","jewel","necklace","earring","bracelet","ring","card","keyring","glove","tie","벨트","스카프","지갑","모자","선글라스","목걸이","귀걸이","반지","카드","장갑"] },
  { title: "26FW, 지금 입는 니트", kw: ["knit","sweater","cardigan","pullover","turtleneck","니트","스웨터","가디건","풀오버"] },
  { title: "한 벌로 완성", kw: ["dress","skirt","jumpsuit","gown","set","드레스","원피스","스커트","점프수트","세트업"] },
  { title: "바지부터 다르게", kw: ["pants","trouser","jeans","denim","shorts","chino","legging","팬츠","바지","진","데님","슬랙스","쇼츠","치노"] },
];

const PAGES = 4;
const MIN_DISC_RATE = 10;
const PER_SECTION = 100;
const MAX_PER_BRAND = 12;
const NEW_LIMIT_DEFAULT = 100;

// 인기 브랜드(주요 노출) — 진열 선정 시 최우선. bkey 정규화 부분일치로 매칭(예: "Christian Dior"→dior)
const POPULAR = ["gucci","celine","prada","coach","moncler","maisonmargiela","balenciaga","bottegaveneta","miumiu","burberry","saintlaurent","fendi","chloe","dior","cpcompany","stoneisland","thombrowne","lemaire"];
function isPopular(brand: string | null): boolean { const b = bkey(brand ?? ""); return b !== "" && POPULAR.some((k) => b.includes(k)); }
// 단가 밴드 50만~150만원 (섹션의 절반을 이 밴드로)
const BAND_LO = 500000, BAND_HI = 1500000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const bkey = (s: string) => (s || "").toLowerCase().replace(/[^a-z가-힣]/g, "");
// 동일 상품 식별 키 — 브랜드+상품명 정규화(색상/재등록 변형이 다른 goodsNo여도 같은 상품으로 묶음)
const nameKey = (brand: string | null, name: string | null) =>
  bkey(brand ?? "") + "|" + (name ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** 오늘(KST) 날짜 시드 YYYYMMDD */
function todaySeed(): number {
  return parseInt(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10).replace(/-/g, ""), 10);
}
/** 결정적 PRNG (mulberry32) — 같은 시드면 같은 순서, 날짜 바뀌면 라인업 바뀜 */
function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(arr: T[], rnd: () => number): void {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
}

/** 대표 이미지 URL 정규화 (쿼리 제거·소문자) — 없으면 null */
function firstImageUrl(imagesJson: string | null): string | null {
  try {
    const arr = JSON.parse(imagesJson || "[]");
    const u = Array.isArray(arr) && arr.length ? String(arr[0]) : "";
    if (!u) return null;
    return u.split("?")[0].trim().toLowerCase();
  } catch { return null; }
}
/**
 * 동일 상품 정리 — 같은 (브랜드+대표이미지) 그룹에서 재고 있고 차액 큰 하나만 남기고 나머지 active=false.
 * 매일 재고갱신 직후 호출(품절 아닌 중복이 되살아나도 매번 재정리).
 */
export async function dedupeActiveProducts(commit: boolean): Promise<{ groups: number; hidden: number }> {
  const rows = await prisma.product.findMany({
    where: { active: true },
    select: { id: true, brand: true, name: true, imagesJson: true, stock: true, listPrice: true, salePrice: true },
  });
  // 품질 좋은 순으로 정렬 후, 대표이미지 또는 브랜드+상품명 중 하나라도 이미 등장했으면 중복으로 판단해 숨김
  rows.sort((a, b) => {
    const sa = (a.stock ?? 0) > 0 ? 1 : 0, sb = (b.stock ?? 0) > 0 ? 1 : 0;
    if (sa !== sb) return sb - sa; // 재고 있는 것 우선
    const da = (a.listPrice ?? 0) - (a.salePrice ?? 0), db = (b.listPrice ?? 0) - (b.salePrice ?? 0);
    if (da !== db) return db - da; // 차액 큰 것 우선
    const pa = a.salePrice ?? Number.MAX_SAFE_INTEGER, pb = b.salePrice ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb; // 판매가 낮은 것 우선
    return a.id < b.id ? -1 : 1;
  });
  const seenImg = new Set<string>();
  const seenName = new Set<string>();
  const losers: string[] = [];
  const dupKeys = new Set<string>();
  for (const r of rows) {
    const img = firstImageUrl(r.imagesJson);
    const imgK = img; // 대표이미지 URL 단독(브랜드 표기가 달라도 동일 이미지면 같은 상품) — 가장 정확
    const nameK = nameKey(r.brand, r.name);
    const dupByImg = imgK != null && seenImg.has(imgK);
    const dupByName = seenName.has(nameK);
    if (dupByImg || dupByName) {
      losers.push(r.id);
      dupKeys.add(dupByImg && imgK ? imgK : nameK);
    } else {
      if (imgK) seenImg.add(imgK);
      seenName.add(nameK);
    }
  }
  if (commit && losers.length) {
    const CH = 200;
    for (let i = 0; i < losers.length; i += CH) {
      await prisma.product.updateMany({ where: { id: { in: losers.slice(i, i + CH) } }, data: { active: false } }).catch(() => {});
    }
  }
  return { groups: dupKeys.size, hidden: losers.length };
}
function detectTitle(nm: string): string | null {
  const s = (nm || "").toLowerCase();
  for (const c of SECTION_KW) if (c.kw.some((k) => s.includes(k))) return c.title;
  return null;
}

interface PoolItem { goodsNo: string; goodsNm: string; sellPrice: number; listPrice: number; stock: number; soldOut: boolean; discAmt: number; tier: number }

/**
 * 섹션 재편성 — 카테고리별 '좋은 딜 풀(차액 상위 다수)'에서 매일 날짜 시드로 섞어 100개 선정.
 * → 매일 라인업이 바뀌면서도 딜 품질 유지. 브랜드 다양성 캡 + 동일상품(이미지/이름) 중복 제거.
 */
export async function refillSections(commit: boolean, seed: number = todaySeed(), log: (s: string) => void = () => {}): Promise<{ title: string; n: number }[]> {
  const active = await prisma.product.findMany({ where: { active: true }, select: { id: true, name: true, brand: true, listPrice: true, salePrice: true, imagesJson: true } });
  type Cand = { id: string; brand: string; nameKey: string; imgKey: string | null; sale: number; rate: number; pop: boolean; band: boolean };
  const buckets = new Map<string, Cand[]>();
  for (const s of SECTION_KW) buckets.set(s.title, []);
  for (const p of active) {
    const t = detectTitle(p.name);
    if (!t) continue;
    const lp = p.listPrice ?? 0, sp = p.salePrice ?? 0;
    const rate = lp > 0 && sp > 0 ? Math.round((1 - sp / lp) * 100) : 0;
    buckets.get(t)!.push({
      id: p.id, brand: p.brand ?? "", nameKey: nameKey(p.brand, p.name), imgKey: firstImageUrl(p.imagesJson),
      sale: sp, rate, pop: isPopular(p.brand), band: sp >= BAND_LO && sp <= BAND_HI,
    });
  }
  const rnd = mulberry32(seed >>> 0);
  const seenName = new Set<string>(), seenImg = new Set<string>();
  const out: { title: string; n: number }[] = [];
  const TOPSLICE = 240;
  // 인기브랜드 먼저 + 할인율 높은순 정렬 → 상위 슬라이스만 날짜셔플(매일 로테이션)
  const makePool = (items: Cand[]): Cand[] => {
    const pop = items.filter((x) => x.pop).sort((a, b) => b.rate - a.rate).slice(0, TOPSLICE);
    const rest = items.filter((x) => !x.pop).sort((a, b) => b.rate - a.rate).slice(0, TOPSLICE);
    shuffle(pop, rnd); shuffle(rest, rnd);
    return [...pop, ...rest]; // 인기브랜드 우선
  };
  const BAND_TARGET = Math.floor(PER_SECTION / 2); // 50 — 절반은 50~150만원대
  for (const s of SECTION_KW) {
    const items = buckets.get(s.title)!;
    const bandPool = makePool(items.filter((x) => x.band));
    const restPool = makePool(items.filter((x) => !x.band));
    const per = new Map<string, number>();
    const ids: string[] = [];
    const take = (p: Cand): boolean => {
      if (seenName.has(p.nameKey)) return false;
      if (p.imgKey && seenImg.has(p.imgKey)) return false;
      const k = bkey(p.brand);
      if ((per.get(k) || 0) >= MAX_PER_BRAND) return false;
      ids.push(p.id); per.set(k, (per.get(k) || 0) + 1); seenName.add(p.nameKey); if (p.imgKey) seenImg.add(p.imgKey);
      return true;
    };
    for (const p of bandPool) { if (ids.length >= BAND_TARGET) break; take(p); }       // ① 밴드 절반
    for (const p of restPool) { if (ids.length >= PER_SECTION) break; take(p); }        // ② 나머지로 100까지
    if (ids.length < PER_SECTION) for (const p of bandPool) { if (ids.length >= PER_SECTION) break; take(p); } // ③ 부족분 보충
    if (ids.length < PER_SECTION) for (const p of restPool) { if (ids.length >= PER_SECTION) break; take(p); }
    if (commit) {
      const sec = await prisma.section.findFirst({ where: { title: s.title } });
      if (sec) {
        try {
          await prisma.$transaction([
            prisma.sectionProduct.deleteMany({ where: { sectionId: sec.id } }),
            ...ids.map((productId, i) => prisma.sectionProduct.create({ data: { sectionId: sec.id, productId, sort: i } })),
          ]);
        } catch (e) {
          log(`   ⚠️ 섹션 교체 실패(${s.title}): ${e instanceof Error ? e.message : e}`);
        }
      }
    }
    out.push({ title: s.title, n: ids.length });
  }
  return out;
}

export interface HomeRefreshResult {
  poolSize: number;
  /** 카탈로그 수집에 실패한 브랜드 — 비어있지 않으면 그만큼 갱신에서 빠졌다 */
  poolFailed: string[];
  /** goodsNo 지정 조회로 정확히 대사했는지 (false면 예전 브랜드풀 방식) */
  exactMatched: boolean;
  /** 시세를 확인하지 못한 등록상품 수 */
  unpriced: number;
  /** 고도몰에서 내려가 비활성 처리한 상품 수 */
  delisted: number;
  stockUpdated: number;
  deactivated: number;
  reactivated: number;
  newImported: number;
  newErrors: number;
  dupHidden: number;
  imgFixed: number;
  sections: { title: string; n: number }[];
  committed: boolean;
  ms: number;
}

/** 유명브랜드 카탈로그 수집 → goodsNo별 시세/재고 맵 */
async function collectPool(log?: (s: string) => void): Promise<{ map: Map<string, PoolItem>; failed: string[] }> {
  const map = new Map<string, PoolItem>();
  const failed = new Set<string>();
  for (const b of BRANDS) {
    for (let page = 1; page <= PAGES; page++) {
      try {
        const r = await fetchCatalog({ brand: b.name, sort: "sales", limit: 200, page }); // inStock 필터 없이 전체(품절도 받아 비활성 판단)
        for (const it of r.list) {
          const sell = it.sellPrice ?? 0, list = it.listPrice ?? 0;
          const g = String(it.goodsNo);
          const discAmt = list > 0 && sell > 0 ? list - sell : 0;
          const prev = map.get(g);
          if (!prev || b.tier < prev.tier) {
            map.set(g, { goodsNo: g, goodsNm: it.goodsNm ?? "", sellPrice: sell, listPrice: list, stock: it.stock ?? 0, soldOut: !!it.soldOut, discAmt, tier: b.tier });
          }
        }
        if (r.list.length < 200) break;
      } catch {
        // 카탈로그 API는 짧은 시간에 몰아치면 unauthorized 를 돌려준다.
        // 조용히 넘기면 그 브랜드 상품이 통째로 갱신에서 빠진 채 아무도 모른다.
        failed.add(b.name);
      }
      await sleep(100);
    }
    log?.(`  ${b.name}`);
  }
  return { map, failed: [...failed] };
}

export async function runHomeRefresh(opts: { commit: boolean; injectNew: boolean; newLimit?: number; log?: (s: string) => void } ): Promise<HomeRefreshResult> {
  const t0 = Date.now();
  const log = opts.log ?? (() => {});
  const newLimit = opts.newLimit ?? NEW_LIMIT_DEFAULT;
  // 단일가 마진율은 이 실행 내내 같은 값을 쓴다 (수천 건 루프에서 설정을 매번 읽지 않도록)
  const marginPercent = await getMarginPercent();

  log("① 카탈로그 수집…");
  const { map: pool, failed: poolFailed } = await collectPool();
  log(`   풀 ${pool.size}개${poolFailed.length ? ` (수집실패 ${poolFailed.length}개 브랜드)` : ""}`);

  // ② 재고·가격 최신화 (+품절 비활성 / 재입고 활성)
  //
  // 브랜드 목록은 브랜드당 상위 몇 페이지뿐이라, 그 밖에 있는 등록상품은
  // 예전 코드에서 `풀에 없으면 건너뛰기`로 빠져 등록 당시 가격에 굳어 있었다.
  // 이제 등록된 goodsNo 를 직접 짚어 조회하고, 브랜드풀은 보조로만 쓴다.
  log("② 재고·가격 최신화…");
  const products = await prisma.product.findMany({ select: { id: true, goodsNo: true, active: true, salePrice: true, listPrice: true, stock: true, imagesJson: true } });

  let exact: Map<string, { sellPrice: number; listPrice: number; stock: number; soldOut: boolean; display?: boolean; selling?: boolean }> | null = null;
  try {
    exact = await fetchCatalogByGoodsNos(products.map((p) => p.goodsNo));
    if (!exact) log("   지정 조회 미지원 서버 — 브랜드풀로 대사");
  } catch (e) {
    log(`   지정 조회 실패(${(e as Error).message}) — 브랜드풀로 대사`);
  }
  const exactMatched = exact != null;

  const now = new Date();
  const updates: { id: string; data: Record<string, unknown>; wasActive: boolean; willActive: boolean }[] = [];
  const checked: string[] = []; // 값은 그대로라 확인 시각만 갱신할 상품
  let unpriced = 0, delisted = 0;
  for (const p of products) {
    const e = exact?.get(p.goodsNo);
    const it = e ?? pool.get(p.goodsNo);

    if (!it) {
      // 지정 조회가 성사됐는데도 없으면 고도몰에서 삭제된 상품이다 → 판매 불가.
      // 지정 조회가 아예 안 됐을 땐 API 문제일 수 있으니 손대지 않는다.
      if (exactMatched) {
        delisted++;
        if (p.active) updates.push({ id: p.id, data: { active: false }, wasActive: true, willActive: false });
      } else {
        unpriced++;
      }
      continue;
    }

    // 진열/판매 중지도 노출 대상이 아니다 (지정 조회에서만 내려온다)
    const offShelf = e ? e.display === false || e.selling === false : false;
    // 대표 이미지 없는 상품은 재입고돼도 노출 제외 (연동 제외 정책)
    const willActive = firstImageUrl(p.imagesJson) != null && !(it.soldOut || it.stock <= 0 || offShelf);
    const newSale = it.sellPrice > 0 ? applyMargin(it.sellPrice, marginPercent) : p.salePrice;
    const newList = it.listPrice > 0 ? it.listPrice : p.listPrice;
    const changed = p.active !== willActive || p.stock !== it.stock || p.salePrice !== newSale || p.listPrice !== newList;
    if (changed) {
      updates.push({ id: p.id, data: { active: willActive, stock: it.stock, salePrice: newSale, listPrice: newList, pricedAt: now }, wasActive: p.active, willActive });
    } else {
      checked.push(p.id);
    }
  }
  let stockUpdated = 0, deactivated = 0, reactivated = 0;
  if (opts.commit) {
    const CH = 25;
    for (let i = 0; i < updates.length; i += CH) {
      await Promise.all(updates.slice(i, i + CH).map((u) => prisma.product.update({ where: { id: u.id }, data: u.data }).then(() => {}).catch(() => {})));
    }
    // 값이 그대로인 상품은 확인 시각만 남긴다.
    // updatedAt 을 건드리면 사이트맵의 최종수정일이 매일 전부 바뀌므로 raw 로 pricedAt 만.
    for (let i = 0; i < checked.length; i += 500) {
      const ids = checked.slice(i, i + 500);
      await prisma.$executeRaw`UPDATE "Product" SET "pricedAt" = ${now} WHERE id IN (${Prisma.join(ids)})`.catch(() => {});
    }
  }
  for (const u of updates) {
    stockUpdated++;
    if (u.wasActive && !u.willActive) deactivated++;
    if (!u.wasActive && u.willActive) reactivated++;
  }
  log(`   확인 ${updates.length + checked.length} · 변경 ${stockUpdated} (품절제외 ${deactivated} · 재입고 ${reactivated} · 내려감 ${delisted} · 미확인 ${unpriced})`);

  // ③ 신규 차액 상품 등록
  let newImported = 0, newErrors = 0;
  if (opts.injectNew) {
    log("③ 신규 차액 상품 등록…");
    const existing = new Set(products.map((p) => p.goodsNo));
    const cands = [...pool.values()]
      .filter((it) => !existing.has(it.goodsNo) && !it.soldOut && it.stock > 0 && it.sellPrice > 0 && it.listPrice > 0 && it.discAmt > 0 && Math.round((1 - it.sellPrice / it.listPrice) * 100) >= MIN_DISC_RATE)
      .sort((a, b) => b.discAmt - a.discAmt)
      .slice(0, newLimit)
      .map((it) => it.goodsNo);
    if (opts.commit && cands.length) {
      const r = await importGoodsNos(cands);
      newImported = r.created; newErrors = r.errors.length;
    } else {
      newImported = cands.length; // 미리보기: 등록 예정 수
    }
    log(`   신규 ${newImported}${opts.commit ? "" : "(예정)"}${newErrors ? ` · 실패 ${newErrors}` : ""}`);
  }

  // ③.2 이미지 유실 복구 — 수집이 일시적으로 실패해 이미지가 0장으로 굳은 상품을 되살린다.
  // (비아엘리떼에는 이미지가 있는데 우리 쪽만 비어 노출에서 빠지는 건들)
  log("③.2 이미지 유실 복구…");
  let imgFixed = 0;
  {
    const broken = await prisma.product.findMany({
      where: { OR: [{ imagesJson: null }, { imagesJson: "[]" }] },
      select: { id: true, goodsNo: true, stock: true },
      take: 60, // 한 번에 몰아치면 원본 서버에서 차단당한다
    });
    for (const b of broken) {
      if (!opts.commit) break;
      try {
        const s = await scrapeProduct(goodsViewUrl(b.goodsNo));
        if (s.images.length > 0) {
          await prisma.product.update({
            where: { id: b.id },
            data: { imagesJson: JSON.stringify(s.images), active: (b.stock ?? 0) > 0 },
          });
          imgFixed++;
        }
      } catch { /* 개별 실패는 다음 회차에 재시도 */ }
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  log(`   복구 ${imgFixed}건`);

  // ③.5 동일 상품 정리 (브랜드+대표이미지 기준, 재고갱신 직후라 되살아난 중복도 재정리)
  log("③.5 동일 상품 정리…");
  const dedup = await dedupeActiveProducts(opts.commit);
  log(`   중복 ${dedup.groups}그룹 · ${dedup.hidden}개 비활성`);

  // ④ 섹션 재편성 (매일 로테이션 + 중복 제거)
  log("④ 섹션 재편성…");
  const sections = await refillSections(opts.commit, todaySeed(), log);
  log("   완료");

  return { poolSize: pool.size, poolFailed, exactMatched, unpriced, delisted, stockUpdated, deactivated, reactivated, newImported, newErrors, dupHidden: dedup.hidden, imgFixed, sections, committed: opts.commit, ms: Date.now() - t0 };
}

/** 결과 → 텔레그램 알림 텍스트 */
export function homeRefreshText(r: HomeRefreshResult): string {
  const min = (r.ms / 60000).toFixed(1);
  const secLine = r.sections.map((s) => s.n).join("/");
  return [
    `🔄 <b>홈 자동 갱신 완료</b> (${min}분)`,
    `· 재고·가격 최신화 ${r.stockUpdated}건 (품절제외 ${r.deactivated} · 재입고 ${r.reactivated}${r.delisted ? ` · 내려감 ${r.delisted}` : ""})`,
    ...(r.exactMatched ? [] : [`· ⚠️ 지정 조회 미작동 — 브랜드풀로만 대사${r.unpriced ? ` (미확인 ${r.unpriced}개)` : ""}`]),
    ...(r.poolFailed.length ? [`· ⚠️ 카탈로그 수집 실패: ${r.poolFailed.join(", ")}`] : []),
    `· 신규 등록 ${r.newImported}${r.newErrors ? ` (실패 ${r.newErrors})` : ""}`,
    `· 동일상품 정리 ${r.dupHidden}개 비활성`,
    ...(r.imgFixed ? [`· 이미지 유실 복구 ${r.imgFixed}건`] : []),
    `· 섹션 재편성: ${secLine} (총 ${r.sections.reduce((a, s) => a + s.n, 0)}개)`,
  ].join("\n");
}
