// Demo data — illustrative only. Dishes, prices and labels must be replaced
// with the venue's real records (see the dish-to-product skill). Keep this in
// sync with supabase/seed.sql.
import type { Coupon, InventoryLot, Location, Member, Product, Promotion, RedemptionTicket } from '@/types/domain';
import { VERBUM_LOTS, VERBUM_PRODUCTS } from './catalog-seed';
import { type SeedProduct, withLegalLabel } from './legal-label-seed';

export const WAREHOUSE_ID = 'wh-main';
export const STORE_ID = 'st-hall';

export const SEED_LOCATIONS: Location[] = [
  { id: WAREHOUSE_ID, type: 'warehouse', name: '中央冷凍倉' },
  { id: STORE_ID, type: 'store', name: '會館門市冷凍櫃' },
];

const BASE_PRODUCTS: Product[] = (
  [
  {
    id: '11111111-0000-4000-8000-000000000002',
    slug: 'hong-xun-mi-gao',
    name: '紅蟳米糕',
    category: '主食',
    description: '整隻紅蟳鋪在油飯上蒸透，米粒吸滿蟹膏香。',
    price: 880,
    servings: '4 人份',
    netWeightG: 1200,
    ingredients: ['糯米', '紅蟳', '香菇', '蝦米', '油蔥酥', '醬油'],
    allergens: ['甲殼類', '大豆'],
    storage: '冷凍 −18°C 以下保存',
    shelfLifeDays: 180,
    heating: ['不需解凍，連盤放入電鍋', '外鍋加 2 杯水蒸至開關跳起', '燜 5 分鐘後開蓋'],
    nutrition: '',
    storageType: 'frozen',
    tone: '#A0522D',
    imageUrl: '/products/hong-xun-mi-gao.jpg',
    status: 'ready',
    isActive: true,
  },
  {
    id: '11111111-0000-4000-8000-000000000003',
    slug: 'dong-po-rou',
    name: '東坡肉',
    category: '主菜',
    description: '五花肉滷到筷子一夾就開，醬汁可以拌兩碗飯。',
    price: 520,
    servings: '4 人份',
    netWeightG: 800,
    ingredients: ['豬五花', '醬油', '冰糖', '紹興酒', '蔥', '薑'],
    allergens: ['大豆', '小麥'],
    storage: '冷凍 −18°C 以下保存',
    shelfLifeDays: 180,
    heating: ['冷藏解凍 8 小時', '連汁倒入鍋中小火加熱 8 分鐘', '翻面再加熱 3 分鐘'],
    nutrition: '',
    storageType: 'frozen',
    tone: '#6E3A26',
    imageUrl: '/products/dong-po-rou.jpg',
    status: 'ready',
    isActive: true,
  },
  {
    id: '11111111-0000-4000-8000-000000000005',
    slug: 'wu-liu-ju',
    name: '五柳枝',
    category: '主菜',
    description: '炸魚淋上五色蔬菜糖醋醬，宴席上的壓軸魚料理。',
    price: 760,
    servings: '4 人份',
    netWeightG: null,
    ingredients: ['鱸魚', '紅蘿蔔', '木耳', '洋蔥', '青椒', '糖醋醬'],
    allergens: ['魚類'],
    storage: '',
    shelfLifeDays: null,
    heating: [],
    nutrition: '',
    storageType: 'frozen',
    tone: '#9A4A2C',
    imageUrl: '/products/wu-liu-ju.jpg',
    status: 'draft',
    isActive: false,
  },
  ...VERBUM_PRODUCTS,
  ] as SeedProduct[]
).map(withLegalLabel);

/** US-12.2: demo bundles (bundle_items) and add-on offers; keep in sync with supabase/seed.sql. */
export const SEED_BUNDLES: { id: string; slug: string; name: string; price: number; description: string; base: string; items: { slug: string; qty: number }[] }[] = [
  {
    id: '11111111-0000-4000-8000-000000000201',
    slug: 'ec-set-001',
    name: '團圓三喜組合（花膠雞湯＋中封肉＋油飯）',
    price: 1580,
    description: '一湯一菜一主食，年節圍爐或家裡請客直接上桌。\n\n內含花膠雞湯、筍乾中封肉與招牌油飯各一份，分開單買合計 NT$1,780。',
    base: 'ec-sp-001',
    items: [{ slug: 'ec-sp-001', qty: 1 }, { slug: 'ec-mt-001', qty: 1 }, { slug: 'ec-rc-002', qty: 1 }],
  },
  {
    id: '11111111-0000-4000-8000-000000000202',
    slug: 'ec-set-002',
    name: '雙湯暖心組（黑蒜雞湯＋魚翅羹）',
    price: 1780,
    description: '兩道招牌湯品一次帶回家，天冷時輪流上桌。\n\n內含黑蒜頭燉跑山雞湯與招牌魚翅羹各一份，分開單買合計 NT$1,960。',
    base: 'ec-sp-003',
    items: [{ slug: 'ec-sp-002', qty: 1 }, { slug: 'ec-sp-003', qty: 1 }],
  },
];

export const SEED_ADDONS: { slug: string; addonPrice: number; maxQty: number }[] = [
  { slug: 'ec-rc-001', addonPrice: 299, maxQty: 2 },
  { slug: 'ec-rc-003', addonPrice: 249, maxQty: 1 },
];

/** A bundle's label lists every component; the rest comes from its first dish. */
function bundleProduct(b: (typeof SEED_BUNDLES)[number]): Product {
  const parts = b.items.map((i) => BASE_PRODUCTS.find((p) => p.slug === i.slug)!);
  const base = BASE_PRODUCTS.find((p) => p.slug === b.base)!;
  return {
    ...base,
    id: b.id,
    slug: b.slug,
    name: b.name,
    category: '組合',
    description: b.description,
    price: b.price,
    servings: `${parts.length} 道，約 4 人份`,
    netWeightG: parts.reduce((n, p) => n + (p.netWeightG ?? 0), 0),
    ingredients: parts.map((p) => `${p.name}（${p.ingredients.join('、')}）`),
    allergens: (() => {
      const all = [...new Set(parts.flatMap((p) => p.allergens).filter((a) => a !== '無'))];
      return all.length > 0 ? all : ['無'];
    })(),
    shelfLifeDays: Math.min(...parts.map((p) => p.shelfLifeDays ?? 0)),
    nutrition: '各組成商品的營養標示見單品頁。',
  };
}

export const SEED_PRODUCTS: Product[] = [...BASE_PRODUCTS, ...SEED_BUNDLES.map(bundleProduct)];

/** Lots per product per location; expiry offsets keep FEFO meaningful in demos. */
export const SEED_LOTS: (Omit<InventoryLot, 'expiresOn'> & { expiresInDays: number })[] = [
  { id: 'lot-4', productId: '11111111-0000-4000-8000-000000000002', locationId: WAREHOUSE_ID, lotNo: 'HXM-A01', qty: 9, expiresInDays: 150 },
  { id: 'lot-5', productId: '11111111-0000-4000-8000-000000000002', locationId: STORE_ID, lotNo: 'HXM-S01', qty: 3, expiresInDays: 120 },
  { id: 'lot-6', productId: '11111111-0000-4000-8000-000000000003', locationId: WAREHOUSE_ID, lotNo: 'DPR-A01', qty: 1, expiresInDays: 150 },
  { id: 'lot-7', productId: '11111111-0000-4000-8000-000000000003', locationId: STORE_ID, lotNo: 'DPR-S01', qty: 1, expiresInDays: 140 },
  ...VERBUM_LOTS,
];

export const DEMO_MEMBERS: Member[] = [
  { id: '22222222-0000-4000-8000-000000000001', phone: '0912345678', displayName: '陳小美', role: 'customer', points: 120, lineUserId: 'U-demo-xiaomei' },
  { id: '22222222-0000-4000-8000-000000000002', phone: '0922000111', displayName: '王姐', role: 'staff', points: 0 },
  { id: '22222222-0000-4000-8000-000000000003', phone: '0933000222', displayName: '林經理', role: 'admin', points: 0 },
];

function isoDate(daysFromToday: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

export function seedLots(): InventoryLot[] {
  return SEED_LOTS.map(({ expiresInDays, ...lot }) => ({ ...lot, expiresOn: isoDate(expiresInDays) }));
}

const DAY = 24 * 60 * 60_000;
/** Demo coupons in 陳小美's wallet; keep in sync with supabase/seed.sql (21.2). */
export function seedCoupons(now = new Date()): Coupon[] {
  const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
  return [
    { id: '33333333-0000-4000-8000-000000000001', code: 'WELCOME100', title: '新會員見面禮 NT$100', kind: 'amount', value: 100, maxDiscount: null, minSubtotal: 1000, category: null, startsAt: at(-1), endsAt: at(90), isActive: true },
    { id: '33333333-0000-4000-8000-000000000002', code: 'MAIN90', title: '主菜 9 折（最多折 NT$300）', kind: 'percent', value: 10, maxDiscount: 300, minSubtotal: 0, category: '主菜', startsAt: at(-1), endsAt: at(30), isActive: true },
    { id: '33333333-0000-4000-8000-000000000003', code: 'AUTUMN50', title: '秋季回饋 NT$50（已過期）', kind: 'amount', value: 50, maxDiscount: null, minSubtotal: 0, category: null, startsAt: at(-60), endsAt: at(-1), isActive: true },
  ];
}

/** US-12.1: demo preorder campaigns; keep in sync with supabase/seed.sql. */
export function seedPreorders(now = new Date()) {
  const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
  const day = (days: number) => new Date(now.getTime() + 8 * 3_600_000 + days * DAY).toISOString().slice(0, 10);
  return [
    {
      id: '55555555-0000-4000-8000-000000000001',
      title: '2027 春節年菜預購',
      opensAt: at(-1),
      closesAt: at(30),
      earlyUntil: at(10),
      pickupFrom: day(35),
      pickupTo: day(40),
      isActive: true,
      items: [
        { slug: 'ec-hotpot-001', earlyPrice: 1080, quota: 50 },
        { slug: 'ec-hotpot-002', earlyPrice: 620, quota: 30 },
        { slug: 'ec-bakery-002', earlyPrice: 799, quota: 2 },
      ],
    },
    {
      id: '55555555-0000-4000-8000-000000000002',
      title: '2026 中秋禮盒預購（已截止）',
      opensAt: at(-90),
      closesAt: at(-60),
      earlyUntil: null,
      pickupFrom: day(-55),
      pickupTo: day(-50),
      isActive: true,
      items: [{ slug: 'ec-bakery-001', earlyPrice: null, quota: 100 }],
    },
  ];
}

/** 6.3: demo promotions; keep in sync with supabase/seed.sql. The gift is resolved by slug. */
export function seedPromotions(now = new Date()): (Omit<Promotion, 'giftProductId' | 'giftName'> & { giftSlug: string | null })[] {
  const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
  return [
    { id: '44444444-0000-4000-8000-000000000001', title: '滿 NT$6,000 折 NT$300', kind: 'spend_off', threshold: 6000, value: 300, giftSlug: null, giftQty: 1, category: null, startsAt: at(-1), endsAt: at(60), isActive: true },
    { id: '44444444-0000-4000-8000-000000000002', title: '火鍋任選 2 件折 NT$150', kind: 'qty_off', threshold: 2, value: 150, giftSlug: null, giftQty: 1, category: '火鍋', startsAt: at(-1), endsAt: at(60), isActive: true },
    { id: '44444444-0000-4000-8000-000000000003', title: '滿 NT$8,000 送綠豆椪禮盒', kind: 'spend_gift', threshold: 8000, value: 0, giftSlug: 'ec-bakery-003', giftQty: 1, category: null, startsAt: at(-1), endsAt: at(60), isActive: true },
    { id: '44444444-0000-4000-8000-000000000004', title: '中秋滿 NT$1,000 折 NT$100（已結束）', kind: 'spend_off', threshold: 1000, value: 100, giftSlug: null, giftQty: 1, category: null, startsAt: at(-90), endsAt: at(-30), isActive: true },
  ];
}

/** US-07: gift boxes that can be ordered in bulk (gift_box_settings); keep in sync with supabase/seed.sql. */
export const SEED_GIFT_SETTINGS: { slug: string; minOrderQty: number; leadDays: number }[] = [
  { slug: 'ec-bakery-001', minOrderQty: 20, leadDays: 7 },
  { slug: 'ec-bakery-002', minOrderQty: 20, leadDays: 7 },
  { slug: 'ec-bakery-003', minOrderQty: 20, leadDays: 7 },
];

/** 32.1: demo redemption tickets in 小美's wallet; keep in sync with supabase/seed.sql. */
export function seedTickets(now = new Date()): RedemptionTicket[] {
  const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
  const memberId = DEMO_MEMBERS[0]!.id;
  const base = { memberId, status: 'available' as const, usedAt: null, createdAt: at(-1) };
  return [
    { ...base, id: '55555555-0000-4000-8000-000000000001', code: 'RD260001', title: '喜宴小菜兌換券', description: '到門市櫃檯兌換當日小菜一份（冷盤或滷味，依門市當天供應）。', startsAt: at(-1), endsAt: at(60) },
    { ...base, id: '55555555-0000-4000-8000-000000000002', code: 'RD260002', title: '新人伴手禮兌換券', description: '到門市兌換綠豆椪一個，數量有限，換完為止。', startsAt: at(-1), endsAt: at(30) },
    { ...base, id: '55555555-0000-4000-8000-000000000003', code: 'RD260003', title: '中秋月餅兌換券', description: '中秋檔期的兌換券，示範已過期的樣子。', startsAt: at(-90), endsAt: at(-1) },
  ];
}
