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
  image: string | null;
  url: string;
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
  imagesJson: true,
  category: true,
} as const;

type Row = { goodsNo: string; name: string; brand: string | null; salePrice: number | null; imagesJson: string | null };

function toItem(p: Row): FeedItem {
  return {
    goodsNo: p.goodsNo,
    name: p.name,
    brand: p.brand,
    price: p.salePrice,
    image: firstImage(p.imagesJson),
    url: productUrl(p.goodsNo),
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
