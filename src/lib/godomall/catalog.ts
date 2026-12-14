// 고도몰 상품 카탈로그(목록) 연동 — MD 상품 선별용
// 고도몰 커스텀 API(es_goods 직접 조회)에서 상품 목록을 필터·정렬해 가져온다.
//   엔드포인트: https://api.viaelite.co.kr/concierge/catalog
//   응답: { count, list:[{ goodsNo, goodsNm, brand, sellPrice, listPrice, costPrice,
//                          marginAmt, marginRate, salesQty, views, wish, stock, soldOut, isNew, ... }] }
//
// 브랜드=makerNm(텍스트), 재고=totalStock, 인기=orderGoodsCnt.
// 공급가(costPrice)·마진은 내부 운영용이므로 소비자 화면엔 절대 노출 금지.

const API_BASE = process.env.GODO_SALES_API_URL || "https://api.viaelite.co.kr/concierge/sales";
import { apiKeyFor } from "./apikey";
const API_KEY = apiKeyFor("catalog");

/** catalog 엔드포인트 URL (sales URL에서 경로만 교체) */
function catalogUrl(): string {
  return API_BASE.replace(/\/sales$/, "/catalog");
}

export type CatalogSort = "new" | "sales" | "margin" | "priceHigh" | "priceLow";

export interface CatalogFilters {
  newDays?: number; // 최근 N일 등록 신상만 (0/미지정=전체)
  brand?: string; // 브랜드명 부분일치
  tag?: string; // 검색태그(naverTag) 부분일치 — 예: 국내배송
  minMargin?: number; // 최소 마진율 %
  inStock?: boolean; // 품절 제외
  sort?: CatalogSort; // 정렬 (기본 new)
  limit?: number; // 최대 200
  page?: number; // 1부터
}

export interface CatalogItem {
  goodsNo: string;
  goodsNm: string;
  brand: string; // 제조사=브랜드 (makerNm)
  origin: string; // 원산지
  brandCd: string;
  searchTag: string; // 검색태그(naverTag) — 예: "국내배송"
  sellPrice: number; // 판매가
  listPrice: number; // 정가(시중가)
  costPrice: number; // 공급가(매입원가) — 내부용
  marginAmt: number; // 마진액
  marginRate: number; // 마진율 %
  salesQty: number; // 누적 주문수량(인기)
  views: number; // 조회수
  wish: number; // 찜
  stock: number; // 총 재고
  soldOut: boolean;
  isNew: boolean;
  regDt: string;
  viewUrl: string;
  /// 진열중 여부 — goodsNo 지정 조회에서만 내려온다 (구버전 API는 undefined)
  display?: boolean;
  /// 판매중 여부 — 위와 같음
  selling?: boolean;
}

export interface CatalogResult {
  count: number;
  page: number;
  limit: number;
  sort: CatalogSort;
  list: CatalogItem[];
}

/**
 * 전체 상품 스냅샷 — 고도몰이 한 번에 내려준다.
 *
 * 2026-12-14 부터 고도몰 API 는 요청 파라미터를 일절 받지 않는다(NHN 보안 기준:
 * 키가 새더라도 외부가 조회 내용을 바꿀 수 없어야 한다). 그래서 브랜드·태그·마진·
 * 정렬·페이지 나누기는 전부 여기서 한다.
 *
 * 한 번 받으면 잠깐 들고 있는다 — 한 번의 대사(對査)에서 수십 번 불리기 때문이다.
 */
const SNAPSHOT_TTL_MS = 3 * 60_000;

/** 가격·재고만 담는 전량 피드의 한 줄 — [상품번호, 판매가, 정가, 공급가, 재고, 품절, 진열중, 판매중] */
type PriceRow = [string, number, number, number, number, number, number, number];

let snapCache: {
  at: number;
  list: CatalogItem[];
  truncated: boolean;
  prices: Map<string, CatalogItem>;
  pricesTruncated: boolean;
} | null = null;

/** 숫자만 온 줄을 CatalogItem 모양으로 편다. 상품명·태그는 비어 있다(대사에는 쓰지 않는다). */
function fromPriceRow(r: PriceRow): CatalogItem {
  const [goodsNo, sell, list, cost, stock, soldOut, display, selling] = r;
  const marginAmt = sell - cost;
  return {
    goodsNo: String(goodsNo),
    goodsNm: "",
    brand: "",
    origin: "",
    brandCd: "",
    searchTag: "",
    sellPrice: sell,
    listPrice: list,
    costPrice: cost,
    marginAmt,
    marginRate: sell > 0 ? Math.round((marginAmt / sell) * 100) : 0,
    salesQty: 0,
    views: 0,
    wish: 0,
    stock,
    soldOut: soldOut === 1,
    isNew: false,
    regDt: "",
    viewUrl: `https://viaelite.co.kr/goods/goods_view.php?goodsNo=${goodsNo}`,
    display: display === 1,
    selling: selling === 1,
  };
}

/** 스냅샷이 상한에 걸려 전부가 아닌지 — 이때는 '없다 = 삭제됐다' 로 읽으면 안 된다 */
export async function catalogTruncated(): Promise<boolean> {
  await fetchCatalogSnapshot();
  return snapCache?.truncated ?? false;
}

export async function fetchCatalogSnapshot(force = false): Promise<CatalogItem[]> {
  if (!force && snapCache && Date.now() - snapCache.at < SNAPSHOT_TTL_MS) return snapCache.list;

  const res = await fetch(catalogUrl(), { headers: { "X-API-KEY": API_KEY }, cache: "no-store" });
  if (!res.ok) throw new Error(`카탈로그 API 오류 (${res.status})`);
  const data = await res.json();
  if (data?.error) throw new Error(`카탈로그 API: ${data.message || data.error}`);

  const list: CatalogItem[] = Array.isArray(data?.list)
    ? data.list.map((r: CatalogItem) => ({ ...r, goodsNo: String(r.goodsNo) }))
    : [];

  // 상세가 있는 상품은 상세 쪽을 쓰고, 나머지는 숫자 줄을 편다.
  const prices = new Map<string, CatalogItem>();
  if (Array.isArray(data?.prices)) {
    for (const r of data.prices as PriceRow[]) prices.set(String(r[0]), fromPriceRow(r));
  }
  for (const i of list) prices.set(i.goodsNo, i);

  snapCache = {
    at: Date.now(),
    list,
    truncated: data?.truncated === true,
    prices,
    pricesTruncated: data?.pricesTruncated === true,
  };
  return list;
}

const SORTERS: Record<CatalogSort, (a: CatalogItem, b: CatalogItem) => number> = {
  new: (a, b) => (b.regDt ?? "").localeCompare(a.regDt ?? ""),
  sales: (a, b) => b.salesQty - a.salesQty || (b.regDt ?? "").localeCompare(a.regDt ?? ""),
  margin: (a, b) => b.marginAmt - a.marginAmt || (b.regDt ?? "").localeCompare(a.regDt ?? ""),
  priceHigh: (a, b) => b.sellPrice - a.sellPrice,
  priceLow: (a, b) => a.sellPrice - b.sellPrice,
};

/**
 * 상품 카탈로그 조회 — 부르는 쪽은 예전과 똑같다. 거르고 정렬하는 일만 이쪽으로 옮겼다.
 * 탐색은 예전 서버와 같이 **진열중·판매중** 상품만 본다.
 */
export async function fetchCatalog(filters: CatalogFilters = {}): Promise<CatalogResult> {
  const all = await fetchCatalogSnapshot();
  const sort: CatalogSort = filters.sort ?? "new";
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const page = Math.max(filters.page ?? 1, 1);

  const brand = (filters.brand ?? "").trim().toLowerCase();
  const tag = (filters.tag ?? "").trim().toLowerCase();
  const since =
    filters.newDays && filters.newDays > 0
      ? new Date(Date.now() - filters.newDays * 86400_000)
      : null;

  const rows = all.filter((i) => {
    if (i.display === false || i.selling === false) return false;
    if (brand && !(i.brand ?? "").toLowerCase().includes(brand)) return false;
    if (tag && !(i.searchTag ?? "").toLowerCase().includes(tag)) return false;
    if (filters.inStock && i.soldOut) return false;
    if (filters.minMargin && filters.minMargin > 0 && i.marginRate < filters.minMargin) return false;
    if (since && (!i.regDt || new Date(i.regDt.replace(" ", "T")) < since)) return false;
    return true;
  });

  rows.sort(SORTERS[sort]);
  const slice = rows.slice((page - 1) * limit, page * limit);

  return { count: rows.length, page, limit, sort, list: slice };
}

/** "국내배송" 검색태그가 달린 상품들의 goodsNo 집합 */
export async function fetchDomesticGoodsNos(): Promise<Set<string>> {
  const all = await fetchCatalogSnapshot();
  const set = new Set<string>();
  for (const i of all) {
    if ((i.searchTag ?? "").includes("국내배송")) set.add(i.goodsNo);
  }
  return set;
}

/**
 * 등록된 상품을 goodsNo 로 정확히 짚어 조회한다.
 *
 * 스냅샷에는 **진열·판매 중지 상품도 들어 있다.** 내려간 상품을 '조회 안 됨' 으로
 * 뭉뚱그리면 API 실패와 구분되지 않아, 플랫폼이 멀쩡한 상품을 잘못 내리는 일이 생긴다.
 *
 * 전량 가격 피드(prices)에서 찾는다 — 상품이 몇 만 개든 전부 들어 있다.
 * 못 찾은 goodsNo 는 Map 에 없다 = 고도몰에서 삭제됐다는 뜻이다.
 * 가격 피드마저 상한에 걸렸을 때만 null 을 돌려 호출부가 손대지 않게 한다.
 */
export async function fetchCatalogByGoodsNos(
  goodsNos: string[],
): Promise<Map<string, CatalogItem> | null> {
  const want = new Set(goodsNos.map(String).filter(Boolean));
  const all = await fetchCatalogSnapshot();

  // 스냅샷이 잘렸으면 '없다' 가 '삭제됐다' 를 뜻하지 않는다.
  // 그대로 넘기면 멀쩡한 상품이 무더기로 내려간다 → null 을 돌려 호출부가 손대지 않게 한다.
  if (snapCache?.truncated) return null;
  const out = new Map<string, CatalogItem>();
  for (const i of all) {
    if (want.has(i.goodsNo)) out.set(i.goodsNo, i);
  }
  return out;
}
