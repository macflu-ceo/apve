// 비아엘리떼(고도몰) 스킨이 불러가는 상품 피드 공용 로직.
// 스킨은 PHP를 못 쓰고 고도몰 자동진열도 조건이 빈약해서, 신상품/관련상품 진열을
// 우리 DB(Product)에서 뽑아 JSON으로 넘긴다. 고도몰 상품번호(goodsNo)로 링크를 만든다.
import { prisma } from "@/lib/db";
import { productUrl } from "@/lib/godomall/link";
import { keepProductImages } from "@/lib/godomall/scrape";

/** 스킨에 허용할 출처 — 비아엘리떼 도메인만 */
const ALLOWED = ["https://viaelite.co.kr", "https://www.viaelite.co.kr", "https://m.viaelite.co.kr"];

/**
 * CORS 헤더. 폐쇄몰이므로 아무 사이트나 긁어가지 못하게 Origin을 비아엘리떼로 제한한다.
 * (브라우저 차원의 방어라 완벽하진 않다 — 노출되는 값은 회원이 몰에서 보는 이름·가격·이미지뿐)
 */
export function corsHeaders(origin: string | null): Record<string, string> {
  const ok = origin && ALLOWED.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : ALLOWED[0],
    "Vary": "Origin",
    "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
  };
}

export interface FeedItem {
  goodsNo: string;
  name: string;
  brand: string | null;
  price: number | null;
  /** 정가 — 판매가보다 높을 때만 채운다(취소선용) */
  listPrice: number | null;
  image: string | null;
  url: string;
  /** 정가 대비 할인율(%) — 깎인 게 있을 때만 */
  off: number | null;
}

function firstImage(imagesJson: string | null): string | null {
  if (!imagesJson) return null;
  try {
    const a = JSON.parse(imagesJson);
    if (!Array.isArray(a)) return null;
    // 공통 배너·SNS 아이콘 등 상품컷이 아닌 이미지는 거른다 (쇼핑몰 상세와 같은 기준)
    const imgs = keepProductImages(a.filter((x): x is string => typeof x === "string"));
    return imgs[0] ?? null;
  } catch {
    return null;
  }
}

const SELECT = {
  goodsNo: true,
  name: true,
  brand: true,
  salePrice: true,
  listPrice: true,
  imagesJson: true,
  category: true,
} as const;

type Row = {
  goodsNo: string;
  name: string;
  brand: string | null;
  salePrice: number | null;
  listPrice?: number | null;
  imagesJson: string | null;
};

/** 정가가 판매가보다 높을 때만 할인으로 친다. 90%를 넘으면 정가가 잘못 들어온 것이다. */
function discount(list: number | null | undefined, sale: number | null): { listPrice: number | null; off: number | null } {
  const l = list ?? 0;
  const s = sale ?? 0;
  if (l <= 0 || s <= 0 || l <= s) return { listPrice: null, off: null };
  const off = Math.round(((l - s) / l) * 100);
  if (off < 1 || off > 90) return { listPrice: null, off: null };
  return { listPrice: l, off };
}

function toItem(p: Row): FeedItem {
  const d = discount(p.listPrice, p.salePrice);
  return {
    goodsNo: p.goodsNo,
    name: p.name,
    brand: p.brand,
    price: p.salePrice,
    listPrice: d.listPrice,
    image: firstImage(p.imagesJson),
    url: productUrl(p.goodsNo),
    off: d.off,
  };
}

/** 신상품 — 고도몰에서 들여온 순서(최신 등록)대로. 메인에 이것만 깐다. */
export async function newArrivals(limit: number): Promise<FeedItem[]> {
  const rows = await prisma.product.findMany({
    where: { active: true, salePrice: { gt: 0 }, imagesJson: { not: null } },
    orderBy: { createdAt: "desc" },
    take: limit * 2, // 상품컷이 없는 건 버리므로 넉넉히 뽑는다
    select: SELECT,
  });
  return rows.map(toItem).filter((i) => i.image).slice(0, limit);
}

/**
 * 관련상품 — 같은 카테고리 + 비슷한 가격대.
 * 가격 ±35% 안에서 가격이 가까운 순으로 고르고, 모자라면 같은 카테고리에서 채운다.
 */
export async function relatedGoods(goodsNo: string, limit: number): Promise<FeedItem[]> {
  const base = await prisma.product.findUnique({
    where: { goodsNo },
    select: { goodsNo: true, category: true, salePrice: true, brand: true },
  });
  if (!base) return [];

  const price = base.salePrice ?? 0;
  const common = {
    active: true,
    goodsNo: { not: goodsNo },
    salePrice: { gt: 0 },
    imagesJson: { not: null },
  } as const;

  const picked = new Map<string, FeedItem>();
  const push = (rows: Row[]) => {
    for (const r of rows) {
      if (picked.size >= limit) break;
      if (picked.has(r.goodsNo)) continue;
      const item = toItem(r);
      if (!item.image) continue; // 상품컷 없는 건 진열하지 않는다
      picked.set(r.goodsNo, item);
    }
  };

  // 1순위: 같은 카테고리 + 가격 ±35%
  if (base.category && price > 0) {
    const rows = await prisma.product.findMany({
      where: {
        ...common,
        category: base.category,
        salePrice: { gte: Math.round(price * 0.65), lte: Math.round(price * 1.35) },
      },
      take: limit * 3,
      select: SELECT,
    });
    // 가격이 가까운 순
    rows.sort((a, b) => Math.abs((a.salePrice ?? 0) - price) - Math.abs((b.salePrice ?? 0) - price));
    push(rows);
  }

  // 2순위: 같은 카테고리 아무거나 (가격대 밖)
  if (picked.size < limit && base.category) {
    const rows = await prisma.product.findMany({
      where: { ...common, category: base.category },
      orderBy: { createdAt: "desc" },
      take: limit * 2,
      select: SELECT,
    });
    push(rows);
  }

  // 3순위: 같은 브랜드 (카테고리가 비어있는 상품 대비)
  if (picked.size < limit && base.brand) {
    const rows = await prisma.product.findMany({
      where: { ...common, brand: base.brand },
      orderBy: { createdAt: "desc" },
      take: limit * 2,
      select: SELECT,
    });
    push(rows);
  }

  return [...picked.values()].slice(0, limit);
}

/* ───────────────────────── 회원 메인 진열 ─────────────────────────
 * 비아엘리떼 메인은 신상품 한 줄만 깔고 있었다. 핫딜·브랜드별·카테고리별을
 * 어드민에서 짜 넣을 수 있게, 설정(VipHomeSection)을 읽어 그대로 돌려준다.
 */

export interface FeedBrand {
  name: string;
  count: number;
  url: string;
  /** 버튼 아래 작게 — 카테고리에서 '여성'·'남성' 같은 갈래를 적는다 */
  note?: string;
}

/**
 * 고도몰 카테고리는 '여성 > 의류 > 코트/자켓' 처럼 세 겹이다.
 * 버튼에 그대로 쓰면 길고 '>' 가 줄줄이 선다 — 소분류만 쓰고, 갈래는 작게 붙인다.
 * 소분류가 '기타' 면 그것만으로는 무엇인지 모르니 대분류를 앞에 붙인다.
 */
export function prettyCategory(raw: string): { label: string; note: string } {
  const parts = raw.split(">").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { label: raw, note: "" };
  const last = parts[parts.length - 1];
  const mid = parts.length >= 3 ? parts[parts.length - 2] : "";
  const head = parts.length >= 2 ? parts[0] : "";
  if (/^(기타|전체)$/.test(last) && mid) return { label: `${mid} 기타`, note: head };
  return { label: last, note: [head, parts.length >= 3 ? mid : ""].filter(Boolean).join(" · ") };
}

export interface FeedSection {
  kind: string;
  title: string;
  subtitle: string | null;
  /** '전체보기' 를 걸 고도몰 주소 (없으면 안 건다) */
  moreUrl: string | null;
  items: FeedItem[];
  /** kind=brandwall 일 때만 — 로고 자리에 깔 브랜드 버튼들 */
  brands?: FeedBrand[];
}

/** 고도몰 검색으로 보낸다 — 브랜드·카테고리 목록을 따로 만들 것 없이 바로 닿는다 */
function searchUrl(keyword: string): string {
  return `https://viaelite.co.kr/goods/goods_search.php?keyword=${encodeURIComponent(keyword)}`;
}

/** 핫딜 — 정가 대비 많이 내린 순. 정가가 없거나 역전된 건 뺀다. */
async function deals(limit: number, minOff: number): Promise<FeedItem[]> {
  const rows = await prisma.product.findMany({
    where: {
      active: true,
      salePrice: { gt: 0 },
      listPrice: { gt: 0 },
      imagesJson: { not: null },
    },
    orderBy: { createdAt: "desc" },
    take: 600, // 할인율은 DB 에서 정렬할 수 없어 넉넉히 받아 여기서 센다
    select: SELECT,
  });

  return rows
    .map(toItem)
    .filter((i) => i.image && i.off !== null && i.off >= minOff)
    .sort((a, b) => (b.off ?? 0) - (a.off ?? 0))
    .slice(0, limit);
}

/** 브랜드별·카테고리별 — 들여온 순(최신) */
async function byField(field: "brand" | "category", value: string, limit: number): Promise<FeedItem[]> {
  const rows = await prisma.product.findMany({
    where: {
      active: true,
      salePrice: { gt: 0 },
      imagesJson: { not: null },
      [field]: value,
    },
    orderBy: { createdAt: "desc" },
    take: limit * 2,
    select: SELECT,
  });
  return rows.map(toItem).filter((i) => i.image).slice(0, limit);
}

/**
 * 브랜드 버튼 묶음.
 * value 에 쉼표로 적어둔 브랜드를 그 순서대로, 비어 있으면 상품이 많은 순으로.
 */
async function brandWall(value: string | null, size: number): Promise<FeedBrand[]> {
  const rows = await prisma.product.groupBy({
    by: ["brand"],
    where: { active: true, brand: { not: null }, salePrice: { gt: 0 } },
    _count: { _all: true },
    orderBy: { _count: { brand: "desc" } },
    take: 200,
  });
  const counts = new Map<string, number>();
  for (const r of rows) {
    const n = (r.brand ?? "").trim();
    if (n) counts.set(n.toLowerCase(), r._count._all);
  }

  const picked = (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

  const names = picked.length
    ? picked
    : rows.map((r) => (r.brand ?? "").trim()).filter(Boolean);

  return names
    .slice(0, Math.max(4, Math.min(60, size)))
    .map((name) => ({ name, count: counts.get(name.toLowerCase()) ?? 0, url: searchUrl(name) }));
}

/**
 * 카테고리 버튼 묶음 — 한 카테고리 상품을 까는 게 아니라, 고를 수 있게 늘어놓는다.
 * value 에 쉼표로 적어두면 그 순서대로, 비어 있으면 상품이 많은 순으로.
 */
async function catWall(value: string | null, size: number): Promise<FeedBrand[]> {
  const rows = await prisma.product.groupBy({
    by: ["category"],
    where: { active: true, category: { not: null }, salePrice: { gt: 0 } },
    _count: { _all: true },
    orderBy: { _count: { category: "desc" } },
    take: 120,
  });
  const counts = new Map<string, number>();
  for (const r of rows) {
    const n = (r.category ?? "").trim();
    if (n) counts.set(n, r._count._all);
  }

  const picked = (value ?? "")
    .split("|")
    .map((v) => v.trim())
    .filter(Boolean);

  const names = picked.length ? picked : rows.map((r) => (r.category ?? "").trim()).filter(Boolean);

  return names.slice(0, Math.max(4, Math.min(60, size))).map((raw) => {
    const { label, note } = prettyCategory(raw);
    return { name: label, note, count: counts.get(raw) ?? 0, url: searchUrl(label) };
  });
}

/** 어드민이 짜둔 순서대로 메인 진열을 만든다 */
export async function homeSections(): Promise<FeedSection[]> {
  const defs = await prisma.vipHomeSection.findMany({
    where: { active: true },
    orderBy: [{ sort: "asc" }, { createdAt: "asc" }],
  });

  const out: FeedSection[] = [];
  for (const d of defs) {
    const size = Math.max(2, Math.min(40, d.size));
    let items: FeedItem[] = [];
    let moreUrl: string | null = null;

    if (d.kind === "deal") {
      items = await deals(size, Math.max(0, Math.min(90, d.minOff)));
    } else if (d.kind === "new") {
      items = await newArrivals(size);
    } else if (d.kind === "brand" && d.value) {
      items = await byField("brand", d.value, size);
      moreUrl = searchUrl(d.value);
    } else if (d.kind === "category" && d.value) {
      items = await byField("category", d.value, size);
      moreUrl = searchUrl(prettyCategory(d.value).label);
    } else if (d.kind === "brandwall" || d.kind === "catwall") {
      const brands =
        d.kind === "brandwall" ? await brandWall(d.value, size || 24) : await catWall(d.value, size || 20);
      if (brands.length === 0) continue;
      out.push({ kind: d.kind, title: d.title, subtitle: d.subtitle, moreUrl: null, items: [], brands });
      continue;
    }

    // 빈 칸은 내보내지 않는다 — 제목만 남은 섹션이 메인에 서 있으면 더 초라하다
    if (items.length === 0) continue;
    out.push({ kind: d.kind, title: d.title, subtitle: d.subtitle, moreUrl, items });
  }
  return out;
}

/** 메인 공통 설정 — 없으면 기본값 */
export async function homeSetting() {
  const s = await prisma.vipHomeSetting.findUnique({ where: { id: "main" } });
  const banner = {
    on: s?.bannerOn ?? true,
    height: s?.bannerHeight ?? 170,
    eyebrow: s?.bannerEyebrow ?? null,
    title: s?.bannerTitle ?? null,
    text: s?.bannerText ?? null,
    image: s?.bannerImage ?? null,
    link: s?.bannerLink ?? null,
  };
  // 글자도 그림도 없으면 세울 이유가 없다
  const empty = !banner.title && !banner.text && !banner.eyebrow && !banner.image;
  return {
    banner: { ...banner, on: banner.on && !empty && banner.height > 0 },
    // 예전 키 — 스킨이 갱신되기 전에도 깨지지 않게 남겨둔다
    bannerHeight: banner.height,
    notice: s?.notice ?? null,
  };
}
