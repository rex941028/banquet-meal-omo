// US-11.1: privacy policy, terms of service and return policy. Drafted by AI from the rules the
// app already enforces (pickup days, refund days, frozen-food exception) and marked 「待會館與法務確認」
// until the venue and a lawyer have reviewed them. Rules come from the same constants the
// checkout uses, so the pages cannot drift from the code.
//
// Bump POLICY_VERSION whenever the terms or the return policy change. Orders record the version
// the customer agreed to (orders.terms_version), so old orders keep theirs.
import { PICKUP_DAYS } from '@/lib/orders/pickup-deadline';
import { REFUND_DAYS } from '@/lib/refunds/rules';
import { PAYMENT_HOLD_MINUTES, PRICING_RULES } from '@/lib/orders/pricing';
import { OPERATOR, SITE, orPending } from '@/lib/content/site';

export const POLICY_VERSION = '2026-12-19';
export const POLICY_UPDATED_AT = '2026 年 12 月 19 日';
export const POLICY_REVIEW_NOTE = '本條文由 AI 依網站現行規則草擬，待會館與法務確認後正式生效。';

export type PolicySlug = 'privacy' | 'terms' | 'returns';

export interface PolicySection {
  heading: string;
  /** Paragraphs; a line starting with "· " is a list item. */
  body: string[];
}

export interface Policy {
  slug: PolicySlug;
  title: string;
  summary: string;
  sections: PolicySection[];
}

const company = orPending(OPERATOR.company);
const holdHours = PAYMENT_HOLD_MINUTES / 60;

export const POLICIES: Policy[] = [
  {
    slug: 'privacy',
    title: '隱私權政策',
    summary: '我們蒐集哪些個人資料、用在哪裡、保存多久，以及你可以行使的權利。',
    sections: [
      {
        heading: '一、蒐集者與適用範圍',
        body: [
          `本網站「喜宴好味」由${company}（統一編號 ${orPending(OPERATOR.taxId)}）經營，本政策適用於網站、門市取貨與 LINE 官方帳號 ${SITE.lineId} 的服務。`,
          '依個人資料保護法第 8 條，我們在蒐集你的個人資料前，以本政策告知下列事項。',
        ],
      },
      {
        heading: '二、蒐集目的',
        body: [
          '· 會員身分驗證與登入（〇六九 契約、類似契約或其他法律關係事務）。',
          '· 訂單處理、轉帳對帳、門市取貨、退貨與退款（〇九〇 消費者、客戶管理與服務；一四八 網路購物及其他電子商務）。',
          '· 會員點數的累積、折抵與到期提醒。',
          '· 取貨、付款與點數相關通知；客服問答紀錄的品質改善。',
        ],
      },
      {
        heading: '三、個人資料類別',
        body: [
          '· 識別類：手機號碼、會員暱稱。',
          '· 交易類：訂單內容、金額、轉帳末五碼、取貨與退貨紀錄、點數異動。',
          '· 服務紀錄：AI 客服的提問與回答（送出前會遮蔽電話、地址等個資）。',
          '我們不蒐集信用卡號，也不保存你的銀行帳號全碼。',
        ],
      },
      {
        heading: '四、利用期間、地區、對象與方式',
        body: [
          '· 期間：會員存續期間，以及依商業會計法保存交易憑證的 5 年。',
          '· 地區：中華民國境內，以及我們使用的雲端主機所在地。',
          `· 對象：本公司與${SITE.storeName}的門市人員；依法令要求時提供給主管機關。`,
          '· 方式：以電子方式處理，僅在達成上述目的的必要範圍內使用。',
        ],
      },
      {
        heading: '五、你的權利',
        body: [
          '你可以查詢、閱覽、要求補充或更正、停止蒐集處理利用，或刪除你的個人資料。',
          `請透過 LINE 官方帳號 ${SITE.lineId} 或客服電話 ${orPending(OPERATOR.phone)} 提出，我們會在 15 天內回覆。`,
          '若你不提供手機號碼，將無法登入、下單與累積點數，但仍可瀏覽菜單與文章。',
        ],
      },
      {
        heading: '六、Cookie 與安全',
        body: [
          '網站使用必要的 Cookie 記住登入狀態與購物車，不用於廣告追蹤。',
          '傳輸全程加密，資料庫依角色限制讀取權限，門市人員只看得到取貨所需的資訊。',
        ],
      },
    ],
  },
  {
    slug: 'terms',
    title: '服務條款',
    summary: '下單、付款、取貨與會員點數的規則。下單即表示你同意本條款。',
    sections: [
      {
        heading: '一、服務內容',
        body: [
          `本網站販售婚宴會館的冷凍調理包與常溫禮盒，只提供${SITE.storeName}門市自取，不提供宅配。`,
          '商品照片為示意，實際以包裝與食品標示為準。',
        ],
      },
      {
        heading: '二、訂單成立與付款',
        body: [
          `· 送出訂單後，系統會為你保留庫存 ${holdHours} 小時；請在期限內以銀行轉帳付款。`,
          '· 門市核對入帳後訂單才成立，並發出取貨 QR。逾時未付款，訂單會自動取消，折抵的點數會退回。',
          '· 價格以下單當時網站顯示為準，金額一律為新臺幣整數。',
          '· 若因庫存或系統錯誤無法出貨，我們會通知你並全額退款。',
        ],
      },
      {
        heading: '三、取貨',
        body: [
          `確認入帳後，請在第 ${PICKUP_DAYS} 天結束前於營業時間（${SITE.hours}）到門市出示取貨 QR。逾期未取的處理方式見《退換貨政策》。`,
        ],
      },
      {
        heading: '四、會員點數',
        body: [
          `· 每付 NT$${PRICING_RULES.twdPerPoint} 得 1 點，1 點折 NT$1，單筆最多折小計的 ${PRICING_RULES.pointsCapPercent}%。`,
          `· 點數自取得起 ${PRICING_RULES.pointsValidMonths} 個月內有效，到期前 ${PRICING_RULES.pointsReminderDays} 天會提醒。`,
          '· 點數不得兌換現金或轉讓。',
        ],
      },
      {
        heading: '五、其他',
        body: [
          '我們可能因法規或營運需要修改條款，修改後會更新本頁日期；已成立的訂單適用下單時同意的版本。',
          '本條款以中華民國法律為準據法，並以臺灣新北地方法院為第一審管轄法院。',
        ],
      },
    ],
  },
  {
    slug: 'returns',
    title: '退換貨政策',
    summary: '冷凍食品、常溫禮盒的退換貨規則，逾期未取與退款時間。',
    sections: [
      {
        heading: '一、冷凍食品',
        body: [
          '冷凍調理包屬易腐敗商品，依消費者保護法第 19 條及「通訊交易解除權合理例外情事適用準則」，不適用 7 天解除權（鑑賞期）。',
          '商品有瑕疵（包裝破損、退冰、與標示不符）時，請在取貨當天向門市反映，我們會更換或退款。',
        ],
      },
      {
        heading: '二、常溫禮盒與小物',
        body: ['享有 7 天解除權：取貨後 7 天內，保持商品完整與包裝未拆封，帶著取貨 QR 到門市辦理退貨。'],
      },
      {
        heading: '三、逾期未取',
        body: [
          `· 確認入帳後第 ${PICKUP_DAYS} 天結束前未取貨，期限前一天會提醒你。`,
          '· 冷凍食品逾期未取，依食品安全規定報廢，不退款。',
          `· 常溫商品逾期未取，訂單取消並在 ${REFUND_DAYS} 天內退款。`,
        ],
      },
      {
        heading: '四、退款方式與時間',
        body: [
          `退款會在 ${REFUND_DAYS} 天內轉帳到你提供的帳戶；當初使用的點數會退回，退回的點數至少再有效 ${PRICING_RULES.refundedPointsMinDays} 天。`,
        ],
      },
      {
        heading: '五、聯絡我們',
        body: [`LINE 官方帳號 ${SITE.lineId}，或客服電話 ${orPending(OPERATOR.phone)}（${OPERATOR.serviceHours}）。`],
      },
    ],
  },
];

export function getPolicy(slug: PolicySlug): Policy {
  return POLICIES.find((p) => p.slug === slug)!;
}
