import type { ReferralError } from '@/lib/members/referral';
import type { StaffRole } from '@/lib/staff/rules';

export type StaffResult = { ok: true } | { ok: false; message: string };
import type {
  ChatTurn,
  Coupon,
  Promotion,
  AddonOffer,
  PreorderCampaign,
  NewChatTurn,
  InventoryLot,
  Location,
  Member,
  Notification,
  MemberCoupon,
  GiftBox,
  GiftRequest,
  TraceRecord,
  NotificationDelivery,
  Order,
  PickupSlot,
  PointEntry,
  Product,
  Refund,
  ProductWithStock,
  StockAdjustment,
  ProductReview,
  LotRecall,
  MemberTierStatus,
  BirthdayStatus,
  ReferralStatus,
  AuditEntry,
  StaffMember,
  LotRecallPreview,
  FavoriteItem,
  RedemptionTicket,
} from '@/types/domain';
import type {
  CancelOrderResult,
  CommitResult,
  CreateOrderInput,
  CreateOrderResult,
  PaymentConfirmation,
  RedeemResult,
  MarkRefundResult,
  PickupDeadlineRun,
  RescheduleResult,
  IssueCouponInput,
  SavePromotionInput,
  PlacePreorderInput,
  PlacePreorderResult,
  SavePreorderInput,
  SavePromotionResult,
  ClaimedDelivery,
  GiftRequestInput,
  GiftRequestResult,
  SaveTraceInput,
  SaveTraceResult,
  TraceDocument,
  RetryDeliveryResult,
  IssueCouponResult,
  RegisterReturnInput,
  RegisterReturnResult,
  ReturnableOrder,
  SubmitReviewInput,
  SubmitReviewResult,
  ModerateReviewInput,
  ReviewFilter,
  TicketLookup,
  IssueTicketInput,
  IssueTicketResult,
} from '@/types/contracts';
import type { AnalyticsSource, TableStat } from '@/types/analytics';
import type { SendOutcome } from '@/lib/notifications/delivery';
import type { AlertKind, AlertLevel, StockAlert } from '@/lib/inventory/alerts';

/** 30.3: an alert the daily job logged. */
export interface StockAlertLogEntry {
  id: string;
  kind: AlertKind;
  level: AlertLevel;
  productName: string;
  lotNo: string | null;
  qty: number;
  expiresOn: string | null;
  createdAt: string;
}

export interface LabelUpdate {
  name: string;
  price: number;
  servings: string;
  category: string;
  description: string;
  ingredients: string[];
  allergens: string[];
  netWeightG: number | null;
  storage: string;
  shelfLifeDays: number | null;
  heating: string[];
  storageType: Product['storageType'];
  dietType: Product['dietType'];
  ingredientOrigin: string;
  madeIn: string;
  additives: string[];
  makerName: string;
  makerPhone: string;
  makerAddress: string;
  liabilityInsuranceNo: string;
  foodBusinessRegNo: string;
}

export interface PickupQueueItem {
  order: Order;
  customerName: string;
}

export interface AdminOrderRow {
  order: Order;
  customerName: string;
}

/**
 * Data access contract. Two drivers implement it: `supabase` (production,
 * every write goes through a Postgres function) and `memory` (demo mode).
 */
export type SetBirthdayResult =
  | { ok: true; gifted: boolean }
  | { ok: false; code: 'INVALID' | 'LOCKED'; message: string };

export interface Repo {
  readonly mode: 'supabase' | 'memory';

  // Catalog (package A1)
  listProducts(opts?: { includeInactive?: boolean }): Promise<ProductWithStock[]>;
  getProduct(slug: string): Promise<ProductWithStock | null>;

  // Orders & payments (package A2)
  placeOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  getOrder(id: string): Promise<Order | null>;
  /** Staff confirm a bank transfer; idempotent per order (spec 11.5, 32.3). */
  confirmPayment(c: PaymentConfirmation): Promise<CommitResult>;
  releaseExpired(now?: Date): Promise<number>;
  /** The member cancels their own pending order: releases the hold and returns points once. */
  cancelOrder(orderId: string, memberId: string): Promise<CancelOrderResult>;
  /** Spec 31.7: slots from now to 14 days ahead at a store, with their bookings. */
  listPickupSlots(locationId: string): Promise<PickupSlot[]>;
  /** Spec 31.7 AC-3: move the member's own order to another slot that has room, before the pickup deadline. */
  reschedulePickup(orderId: string, memberId: string, slotId: string): Promise<RescheduleResult>;
  /** Daily job: keep 14 days of slots available. Returns slots created. */
  ensurePickupSlots(now?: Date): Promise<number>;

  // Stock alerts (30.3)
  /** Back office: low stock and expiring or expired lots as they stand now. */
  listStockAlerts(now?: Date): Promise<StockAlert[]>;
  /** Daily job: log alerts that are new for their item and level; returns how many. */
  raiseStockAlerts(now?: Date): Promise<number>;
  /** Back office: what the daily job logged, newest first. */
  listStockAlertLog(limit?: number): Promise<StockAlertLogEntry[]>;
  /** Safety stock per active product (default 3). */
  listSafetyStock(): Promise<{ slug: string; name: string; safetyStock: number }[]>;
  /** Admin: set one product's safety stock (0 turns stock alerts off). */
  setSafetyStock(slug: string, qty: number, staffId: string): Promise<{ ok: true } | { ok: false; message: string }>;

  // Gift boxes (US-07)
  /** Gift boxes with their minimum quantity, lead days and supply. */
  listGiftBoxes(): Promise<GiftBox[]>;
  /** One gift box by product slug, or null when the product is not a gift box. */
  getGiftBox(slug: string): Promise<GiftBox | null>;
  /** Send a request; the same requestKey returns the same request. */
  submitGiftRequest(input: GiftRequestInput): Promise<GiftRequestResult>;
  /** Back office: every request, newest first. */
  listGiftRequests(): Promise<GiftRequest[]>;
  /** Staff confirm or decline a pending request. */
  setGiftRequestStatus(number: string, status: 'confirmed' | 'declined', staffId: string): Promise<{ ok: boolean; reason?: 'NOT_FOUND' | 'NOT_PENDING' }>;

  // Traceability (12.10, read by 31.3)
  /** Admin: create or update the record of one product lot, uploading the certificate first. */
  saveTraceRecord(input: SaveTraceInput): Promise<SaveTraceResult>;
  /** Back office: every record, drafts included. */
  listTraceRecords(): Promise<TraceRecord[]>;
  /** Package QR: the published record of exactly this product lot, or null. */
  findPublishedTrace(productSlug: string, lotNo: string): Promise<TraceRecord | null>;
  /** The certificate of a published record (staff may also open drafts). */
  getTraceDocument(recordId: string): Promise<TraceDocument | null>;

  // Notification delivery (4.1)
  /** Back office: LINE copies of notifications, newest first. */
  listNotificationDeliveries(opts?: { status?: NotificationDelivery['status']; limit?: number }): Promise<NotificationDelivery[]>;
  /** Staff press 重試 on a failed or skipped delivery. */
  retryNotificationDelivery(id: string, staffId: string): Promise<RetryDeliveryResult>;
  /** Sender job: take due deliveries (each claim is one attempt). */
  claimNotificationDeliveries(limit: number, now?: Date): Promise<ClaimedDelivery[]>;
  /** Sender job: report one attempt; returns the delivery's new status. */
  recordNotificationDelivery(id: string, outcome: SendOutcome, now?: Date): Promise<NotificationDelivery['status'] | 'not_found'>;

  // Redemption tickets (32.1 兌換券)
  /** The member's own tickets, newest first. */
  listMemberTickets(memberId: string): Promise<RedemptionTicket[]>;
  /** Store staff: look a ticket up (commit false) or redeem it once (commit true). */
  redeemTicket(code: string, staffId: string, commit: boolean): Promise<TicketLookup>;
  /** Admins only. */
  issueTicket(input: IssueTicketInput): Promise<IssueTicketResult>;

  // Back-office notifications (補充 US-14.3, #137): each staff member's own read marks.
  listInboxReads(staffId: string): Promise<string[]>;
  markInboxRead(staffId: string, keys: string[]): Promise<void>;

  // Staff accounts (補充 US-14.4, #138). Admins only.
  listStaff(): Promise<StaffMember[]>;
  /** Make a phone number staff with a role; a new phone gets an account it signs in to with the SMS code. */
  addStaff(phone: string, role: StaffRole, adminId: string): Promise<StaffResult>;
  setStaffRole(memberId: string, role: StaffRole, adminId: string): Promise<StaffResult>;
  setStaffDisabled(memberId: string, disabled: boolean, adminId: string): Promise<StaffResult>;

  // Back-office audit log (補充 US-14.1, #135). Admins only; entries are written by the actions themselves.
  listAuditLog(): Promise<AuditEntry[]>;
  /** AC-5: a second administrator signs off a large refund. The one who paid it cannot. */
  reviewAuditEntry(id: string, adminId: string): Promise<{ ok: true; already: boolean } | { ok: false; message: string }>;

  // LINE Login (1.5, #93). Server only: the callback and the sign-in call these, never the browser.
  /** The member bound to this LINE user, or null. */
  findMemberByLine(lineUserId: string): Promise<Member | null>;
  /** Bind a LINE user to a member once. A LINE user bound elsewhere, or a member bound to another LINE user, is refused. */
  bindLine(memberId: string, lineUserId: string): Promise<{ ok: true } | { ok: false; code: 'LINE_TAKEN' | 'HAS_OTHER_LINE' }>;

  // Referrals (21.14, #92).
  /** The member's own code (made on first use) and the state of the code they entered. */
  getReferral(memberId: string): Promise<ReferralStatus>;
  /** A new member enters a friend's code before their first order. */
  applyReferralCode(memberId: string, code: string): Promise<{ ok: true } | { ok: false; code: ReferralError; message: string }>;

  // Birthday gifts (US-04.5, #91).
  getBirthday(memberId: string): Promise<BirthdayStatus>;
  /** First entry, or one change; a member who enters a birthday in its month gets this year's gift at once. */
  setBirthday(memberId: string, month: number, day: number): Promise<SetBirthdayResult>;
  /** Daily job: gives this year's gift once to members whose birthday month it is. Returns gifts given. */
  grantBirthdayGifts(now?: Date): Promise<number>;

  // Member tiers (21.1, #90).
  /** The member's tier, spend over the last 12 months, what the next tier needs, and past changes. */
  getMemberTier(memberId: string): Promise<MemberTierStatus>;
  /** Daily job: re-work out every member's tier as old orders leave the 12-month window. Returns tiers changed. */
  refreshMemberTiers(now?: Date): Promise<number>;

  // Lot recalls (US-13.2). Admins only.
  /** Picked-up orders that took this lot number, and the recall if there is one; null when no lot has this number. */
  previewLotRecall(lotNo: string): Promise<LotRecallPreview | null>;
  /**
   * Recalls every lot with this number once: stops selling it, moves open reservations to other
   * lots, and notifies each member who picked it up once. A second call returns the first recall.
   */
  recallLot(lotNo: string, reason: string, adminId: string): Promise<{ ok: true; recall: LotRecall; already: boolean } | { ok: false; code: 'NOT_FOUND' | 'NO_ORDERS' | 'INVALID' | 'FORBIDDEN'; message: string }>;
  listLotRecalls(): Promise<LotRecall[]>;

  // Back-in-stock notices (US-12.3)
  /** Whether the member asked to hear when this product is back. */
  hasRestockRequest(memberId: string, productId: string): Promise<boolean>;
  /** Asks (on) or stops asking (off). Asking needs a product on sale; asking twice keeps one request. */
  setRestockRequest(memberId: string, productId: string, on: boolean): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Sends one back_in_stock notice per request whose product can be bought again, and clears it. Returns how many were sent. */
  notifyRestocked(): Promise<number>;

  // Favorites (3.2)
  /** The member's saved products, newest first, including ones taken off sale. */
  listFavorites(memberId: string): Promise<FavoriteItem[]>;
  /** Saves (on) or removes a product. Saving needs a product on sale; removing always works. */
  setFavorite(memberId: string, productId: string, on: boolean): Promise<{ ok: true } | { ok: false; message: string }>;

  // Reviews (21.3, 21.8)
  /** Newest first. Hidden reviews only with includeHidden (staff, or the author's own order). */
  listReviews(filter?: ReviewFilter): Promise<ProductReview[]>;
  /** The member reviews a dish of an order they picked up; sending again edits it. */
  submitReview(input: SubmitReviewInput): Promise<SubmitReviewResult>;
  /** Staff only. */
  moderateReview(input: ModerateReviewInput): Promise<{ ok: true } | { ok: false; message: string }>;

  // Coupons (21.2, 21.15)
  /** The member's own wallet, newest first. */
  listMemberCoupons(memberId: string): Promise<MemberCoupon[]>;
  /** Admin: create a coupon (or reuse one by code) and hand it to every customer or one phone. */
  issueCoupon(input: IssueCouponInput): Promise<IssueCouponResult>;
  /** Admin overview: every coupon with how many were handed out and used. */
  listCoupons(): Promise<{ coupon: Coupon; issued: number; used: number }[]>;

  // Preorders (US-12.1)
  /** Campaigns shoppers can see (active ones); `all` (admins) includes paused ones. */
  listPreorderCampaigns(opts?: { all?: boolean }): Promise<PreorderCampaign[]>;
  getPreorderCampaign(id: string): Promise<PreorderCampaign | null>;
  placePreorder(input: PlacePreorderInput): Promise<PlacePreorderResult>;
  /** Admins only. */
  savePreorderCampaign(input: SavePreorderInput): Promise<{ ok: true; id: string } | { ok: false; message: string }>;
  setPreorderActive(id: string, active: boolean, staffId: string): Promise<{ ok: true } | { ok: false; message: string }>;

  // Bundles and add-ons (US-12.2)
  /** Active offers for checkout; `all` (admins) includes paused ones. */
  listAddonOffers(opts?: { all?: boolean }): Promise<AddonOffer[]>;
  /** Admins only. */
  saveAddonOffer(input: { slug: string; addonPrice: number; maxQty: number; isActive: boolean; staffId: string }): Promise<{ ok: true } | { ok: false; message: string }>;

  // Promotions (6.3)
  /** Running promotions for the cart and checkout; `all` (admins) includes ended and paused ones. */
  listPromotions(opts?: { all?: boolean }): Promise<Promotion[]>;
  /** Admins only. */
  savePromotion(input: SavePromotionInput): Promise<SavePromotionResult>;
  /** Admins only: pause or resume a promotion. */
  setPromotionActive(id: string, active: boolean, staffId: string): Promise<{ ok: true } | { ok: false; message: string }>;

  // Members & points (package B1)
  findMemberByPhone(phone: string): Promise<Member | null>;
  getMember(id: string): Promise<Member | null>;
  listMemberOrders(memberId: string): Promise<Order[]>;
  listPointEntries(memberId: string): Promise<PointEntry[]>;
  /** Daily job: expire credits whose 12 months have passed. Returns the points expired. */
  expirePoints(now?: Date): Promise<number>;
  listNotifications(memberId: string): Promise<Notification[]>;
  /** Daily job: remind once per credit that expires within 30 days. Returns reminders sent. */
  remindExpiringPoints(now?: Date): Promise<number>;

  // Store (package B3)
  listPickupQueue(locationId: string): Promise<PickupQueueItem[]>;
  lookupPickup(token: string, locationId: string): Promise<RedeemResult>;
  redeemPickup(token: string, locationId: string, staffId: string): Promise<RedeemResult>;
  /** Spec 31.4: an order looked up by number for the store return screen. */
  findOrderForReturn(orderNumber: string): Promise<ReturnableOrder | null>;
  registerReturn(input: RegisterReturnInput): Promise<RegisterReturnResult>;
  /** Spec 31.6, daily job: remind the day before the deadline, then handle overdue orders. Idempotent. */
  processPickupDeadlines(now?: Date): Promise<PickupDeadlineRun>;
  /** Refunds owed after returns and overdue orders (CPA art. 19-2: within 15 days). Staff see all, members their own. */
  listRefunds(filter?: { orderId?: string; openOnly?: boolean }): Promise<Refund[]>;
  /** Staff mark a refund as sent back. Idempotent. */
  markRefundPaid(refundId: string, staffId: string): Promise<MarkRefundResult>;

  // Admin
  listLocations(): Promise<Location[]>;
  listLots(): Promise<(InventoryLot & { productName: string; locationName: string })[]>;
  listAdjustments(): Promise<StockAdjustment[]>;
  adjustStock(lotId: string, delta: number, reason: string, actorId: string): Promise<{ ok: boolean; message?: string }>;
  updateProduct(slug: string, update: LabelUpdate, actorId?: string): Promise<Product>;
  setProductActive(slug: string, active: boolean): Promise<{ ok: boolean; message?: string }>;
  /** Newest first. May leave out older orders, but never one that is still waiting for its transfer. */
  listAllOrders(): Promise<AdminOrderRow[]>;

  // AI customer service (spec 22.1, 22.3, 22.10)
  /** Stores one turn. Server-side only: `turn.memberId` must come from the verified session, never from the request body. */
  logChatTurn(turn: NewChatTurn): Promise<void>;
  /** Newest first; staff only. */
  listChatTurns(opts?: { followupOnly?: boolean; limit?: number }): Promise<ChatTurn[]>;
  /** Staff close a follow-up once; false when it was already closed or does not exist. */
  markChatFollowedUp(turnId: string, staffId: string): Promise<boolean>;

  // Analytics (補充 US-13). Raw rows only; every figure is computed once in lib/analytics.
  /**
   * Orders, point entries and returns created since `sinceIso`, plus current products, lots and
   * open refunds. The admin pages read through the admin's own session (RLS is_admin);
   * `asService` uses the service role for the token API and storefront recommendations,
   * which have no admin session. Never pass its rows to the browser.
   */
  getAnalyticsSource(sinceIso: string, opts?: { asService?: boolean }): Promise<AnalyticsSource>;
  /** Row count and newest row per table, for the system status board. */
  tableStats(): Promise<TableStat[]>;
}

