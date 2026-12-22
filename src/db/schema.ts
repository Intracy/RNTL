import { sql } from "drizzle-orm";
import { boolean, customType, date, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { ContactType, ItemBase, ModelKind, ProjectStatus, ReservationState } from "@/lib/domain";

const daterange = customType<{ data: string }>({ dataType: () => "daterange" });
const id = () => uuid("id").primaryKey().defaultRandom();
const at = (n: string) => timestamp(n, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();

/* ── Anmeldung (Tabellen von Better Auth, Benutzer um Rolle und Rechte ergänzt) ── */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: created(),
  updatedAt: at("updated_at").notNull().defaultNow(),
  twoFactorEnabled: boolean("two_factor_enabled").default(false),
  role: text("role").notNull().default("crew"),
  extraRights: text("extra_rights").array().notNull().default(sql`'{}'`),
  active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  contactId: uuid("contact_id"),
  phone: text("phone"),
  lastLoginAt: at("last_login_at"),
});
export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: at("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: created(),
  updatedAt: at("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user").on(t.userId)]);
export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: at("access_token_expires_at"),
  refreshTokenExpiresAt: at("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: created(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user").on(t.userId)]);
export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: at("expires_at").notNull(),
  createdAt: created(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("verification_identifier").on(t.identifier)]);
export const twoFactor = pgTable("two_factor", {
  id: text("id").primaryKey(),
  secret: text("secret").notNull(),
  backupCodes: text("backup_codes").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  verified: boolean("verified").default(true),
  failedVerificationCount: integer("failed_verification_count").default(0),
  lockedUntil: at("locked_until"),
}, (t) => [index("two_factor_user").on(t.userId)]);

/* ── Grundlagen ── */
export const settings = pgTable("settings", { key: text("key").primaryKey(), value: jsonb("value").notNull() });
export const files = pgTable("files", {
  id: id(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  path: text("path").notNull(),
  isPublic: boolean("is_public").notNull().default(false),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  kind: text("kind").notNull().default("dokument"),
  createdAt: created(),
}, (t) => [index("files_entity").on(t.entity, t.entityId)]);
export const audit = pgTable("audit", {
  id: id(),
  userId: text("user_id"),
  userName: text("user_name"),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull(),
  action: text("action").notNull(),
  detail: jsonb("detail").$type<Record<string, unknown>>(),
  at: at("at").notNull().defaultNow(),
}, (t) => [index("audit_entity").on(t.entity, t.entityId), index("audit_at").on(t.at)]);
export const outbox = pgTable("outbox", {
  id: id(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  createdAt: created(),
  sentAt: at("sent_at"),
  tries: integer("tries").notNull().default(0),
  error: text("error"),
});

/* ── Inventar ── */
export const locations = pgTable("locations", { id: id(), name: text("name").notNull(), site: text("site").notNull().default("Hauptlager") });
export const models = pgTable("models", {
  id: id(),
  manufacturer: text("manufacturer").notNull().default(""),
  name: text("name").notNull(),
  category: text("category").notNull(),
  kind: text("kind").$type<ModelKind>().notNull().default("einzel"),
  description: text("description").notNull().default(""),
  image: text("image"),
  manufacturerUrl: text("manufacturer_url"),
  supportUrl: text("support_url"),
  manualUrl: text("manual_url"),
  specs: jsonb("specs").$type<Record<string, string>>().notNull().default({}),
  includes: text("includes").notNull().default(""),
  mount: text("mount"),
  batteryType: text("battery_type"),
  weightG: integer("weight_g"),
  volumeL: real("volume_l"),
  powerW: integer("power_w"),
  dayPrice: integer("day_price"),
  weekPrice: integer("week_price"),
  deposit: integer("deposit"),
  replacementValue: integer("replacement_value"),
  shopVisible: boolean("shop_visible").notNull().default(false),
  bufferDays: integer("buffer_days").notNull().default(0),
  minStock: integer("min_stock"),
  originCountry: text("origin_country"),
  customsCode: text("customs_code"),
  firmwareUrl: text("firmware_url"),
  firmwareModule: text("firmware_module"),
  firmwareName: text("firmware_name"),
  firmwareLatest: text("firmware_latest"),
  firmwareDate: text("firmware_date"),
  firmwareNotesUrl: text("firmware_notes_url"),
  firmwareState: text("firmware_state").notNull().default("offen"),
  firmwareError: text("firmware_error"),
  firmwareHash: text("firmware_hash"),
  firmwareCheckedAt: at("firmware_checked_at"),
  createdAt: created(),
}, (t) => [index("models_category").on(t.category)]);
export const modelParts = pgTable("model_parts", {
  parentId: uuid("parent_id").notNull().references(() => models.id, { onDelete: "cascade" }),
  childId: uuid("child_id").notNull().references(() => models.id, { onDelete: "cascade" }),
  qty: integer("qty").notNull().default(1),
}, (t) => [primaryKey({ columns: [t.parentId, t.childId] })]);
export const invoices = pgTable("invoices", {
  id: id(),
  dealer: text("dealer").notNull().default(""),
  number: text("number").notNull().default(""),
  date: date("date"),
  net: integer("net"),
  gross: integer("gross"),
  fileId: uuid("file_id"),
  source: text("source").notNull().default("upload"),
  sevdeskId: text("sevdesk_id"),
  lines: jsonb("lines").$type<InvoiceLine[]>().notNull().default([]),
  state: text("state").notNull().default("offen"),
  note: text("note"),
  createdAt: created(),
});
export type InvoiceLine = { title: string; qty: number; net: number; serial?: string; itemIds?: string[] };
export const items = pgTable("items", {
  id: id(),
  modelId: uuid("model_id").notNull().references(() => models.id),
  code: text("code").notNull().unique(),
  number: text("number").notNull().unique(),
  serial: text("serial"),
  rfid: text("rfid"),
  quantity: integer("quantity").notNull().default(1),
  base: text("base").$type<ItemBase>().notNull().default("ok"),
  baseNote: text("base_note"),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  caseId: uuid("case_id"),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  dealer: text("dealer"),
  purchaseDate: date("purchase_date"),
  priceNet: integer("price_net"),
  priceGross: integer("price_gross"),
  valueNote: text("value_note"),
  warrantyUntil: date("warranty_until"),
  depreciation: text("depreciation").notNull().default("auto"),
  depreciationYears: integer("depreciation_years").notNull().default(7),
  marketValue: integer("market_value"),
  insuredValue: integer("insured_value"),
  policy: text("policy"),
  condition: text("condition").notNull().default("A"),
  hours: integer("hours"),
  cycles: integer("cycles"),
  capacityPct: integer("capacity_pct"),
  wattHours: integer("watt_hours"),
  firmwareInstalled: text("firmware_installed"),
  dayPrice: integer("day_price"),
  shopVisible: boolean("shop_visible"),
  includes: text("includes"),
  custom: jsonb("custom").$type<Record<string, string>>().notNull().default({}),
  notes: text("notes").notNull().default(""),
  labeledAt: at("labeled_at"),
  archivedAt: at("archived_at"),
  archivedReason: text("archived_reason"),
  createdAt: created(),
}, (t) => [index("items_model").on(t.modelId), index("items_case").on(t.caseId), uniqueIndex("items_rfid").on(t.rfid)]);
export const batteryLogs = pgTable("battery_logs", {
  id: id(),
  itemId: uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
  capacityPct: integer("capacity_pct").notNull(),
  cycles: integer("cycles"),
  at: at("at").notNull().defaultNow(),
});
export const licenses = pgTable("licenses", {
  id: id(),
  name: text("name").notNull(),
  type: text("type").notNull().default("Abo, jährlich"),
  installedOn: text("installed_on").notNull().default(""),
  expiresAt: date("expires_at"),
  autoRenew: boolean("auto_renew").notNull().default(true),
  cancelPlanned: boolean("cancel_planned").notNull().default(false),
  costYear: integer("cost_year"),
  access: text("access").notNull().default(""),
  notes: text("notes").notNull().default(""),
});
export const stocktakes = pgTable("stocktakes", {
  id: id(),
  name: text("name").notNull(),
  locationId: uuid("location_id"),
  startedAt: at("started_at").notNull().defaultNow(),
  closedAt: at("closed_at"),
});
export const stocktakeScans = pgTable("stocktake_scans", {
  stocktakeId: uuid("stocktake_id").notNull().references(() => stocktakes.id, { onDelete: "cascade" }),
  itemId: uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
  qty: integer("qty").notNull().default(1),
  at: at("at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.stocktakeId, t.itemId] })]);

/* ── Kontakte und Projekte ── */
export const contacts = pgTable("contacts", {
  id: id(),
  type: text("type").$type<ContactType>().notNull().default("firma"),
  name: text("name").notNull(),
  person: text("person").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""),
  vatId: text("vat_id"),
  discountPct: integer("discount_pct").notNull().default(0),
  depositPct: integer("deposit_pct").notNull().default(100),
  sevdeskId: text("sevdesk_id"),
  notes: text("notes").notNull().default(""),
  createdAt: created(),
});
export const projects = pgTable("projects", {
  id: id(),
  number: text("number").notNull().unique(),
  name: text("name").notNull(),
  parentId: uuid("parent_id"),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  venue: text("venue").notNull().default(""),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  status: text("status").$type<ProjectStatus>().notNull().default("geplant"),
  source: text("source").notNull().default("intern"),
  purpose: text("purpose").notNull().default(""),
  notes: text("notes").notNull().default(""),
  holdUntil: at("hold_until"),
  guestCode: text("guest_code").unique(),
  categoryPrices: jsonb("category_prices").$type<Record<string, number>>().notNull().default({}),
  discountPct: integer("discount_pct").notNull().default(0),
  remindedAt: at("reminded_at"),
  createdBy: text("created_by"),
  createdAt: created(),
}, (t) => [index("projects_dates").on(t.startsOn, t.endsOn)]);
export const projectLines = pgTable("project_lines", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  modelId: uuid("model_id").notNull().references(() => models.id),
  qty: integer("qty").notNull(),
  dayPrice: integer("day_price"),
  note: text("note").notNull().default(""),
}, (t) => [uniqueIndex("project_lines_model").on(t.projectId, t.modelId)]);
export const reservations = pgTable("reservations", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  lineId: uuid("line_id").notNull().references(() => projectLines.id, { onDelete: "cascade" }),
  itemId: uuid("item_id").notNull().references(() => items.id),
  qty: integer("qty").notNull().default(1),
  returnedQty: integer("returned_qty").notNull().default(0),
  exclusive: boolean("exclusive").notNull().default(true),
  state: text("state").$type<ReservationState>().notNull().default("reserviert"),
  period: daterange("period").notNull(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  changedAt: at("changed_at").notNull().defaultNow(),
}, (t) => [index("reservations_project").on(t.projectId), index("reservations_item").on(t.itemId)]);
export const scanEvents = pgTable("scan_events", {
  id: text("id").primaryKey(),
  projectId: uuid("project_id"),
  itemId: uuid("item_id"),
  mode: text("mode").notNull(),
  result: text("result").notNull(),
  userId: text("user_id"),
  at: at("at").notNull().defaultNow(),
});
export const extras = pgTable("extras", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  qty: real("qty").notNull().default(1),
  unit: text("unit").notNull().default("Tag"),
  price: integer("price").notNull(),
  cost: integer("cost").notNull().default(0),
});
export const templates = pgTable("templates", {
  id: id(),
  name: text("name").notNull(),
  lines: jsonb("lines").$type<{ modelId: string; qty: number }[]>().notNull().default([]),
});
export const tasks = pgTable("tasks", {
  id: id(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  dueOn: date("due_on"),
  assignee: text("assignee"),
  doneAt: at("done_at"),
  createdAt: created(),
});
export const offers = pgTable("offers", {
  id: id(),
  number: text("number").notNull().unique(),
  code: text("code").notNull().unique(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("entwurf"),
  detail: text("detail").notNull().default("einzeln"),
  validUntil: date("valid_until").notNull(),
  intro: text("intro").notNull().default(""),
  flatNet: integer("flat_net"),
  snapshot: jsonb("snapshot").$type<OfferSnapshot>().notNull(),
  sentAt: at("sent_at"),
  signedAt: at("signed_at"),
  signedName: text("signed_name"),
  signatureFileId: uuid("signature_file_id"),
  declinedReason: text("declined_reason"),
  sevdeskInvoiceId: text("sevdesk_invoice_id"),
  invoiceStatus: text("invoice_status"),
  stripeSessionId: text("stripe_session_id"),
  paidAt: at("paid_at"),
  createdAt: created(),
});
export type OfferSnapshot = {
  days: number; factor: number; vatRate: number;
  lines: { category: string; title: string; qty: number; dayPrice: number; total: number }[];
  extras: { title: string; qty: number; unit: string; price: number; total: number }[];
  gear: number; services: number; discount: number; discountPct: number; net: number; vat: number; gross: number; deposit: number;
};
export const handovers = pgTable("handovers", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  direction: text("direction").notNull(),
  name: text("name").notNull(),
  note: text("note").notNull().default(""),
  signatureFileId: uuid("signature_file_id"),
  at: at("at").notNull().defaultNow(),
});

/* ── Care ── */
export const repairs = pgTable("repairs", {
  id: id(),
  itemId: uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  state: text("state").notNull().default("gemeldet"),
  blocks: boolean("blocks").notNull().default(true),
  chargeCustomer: boolean("charge_customer").notNull().default(false),
  cost: integer("cost").notNull().default(0),
  dueOn: date("due_on"),
  reportedBy: text("reported_by"),
  createdAt: created(),
  doneAt: at("done_at"),
}, (t) => [index("repairs_item").on(t.itemId)]);
export const inspections = pgTable("inspections", {
  id: id(),
  itemId: uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  intervalMonths: integer("interval_months").notNull().default(12),
  nextDue: date("next_due").notNull(),
  remindedAt: at("reminded_at"),
});
export const inspectionLogs = pgTable("inspection_logs", {
  id: id(),
  inspectionId: uuid("inspection_id").notNull().references(() => inspections.id, { onDelete: "cascade" }),
  passed: boolean("passed").notNull(),
  note: text("note").notNull().default(""),
  by: text("by").notNull(),
  at: at("at").notNull().defaultNow(),
});
export const foundMessages = pgTable("found_messages", {
  id: id(),
  itemId: uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
  contact: text("contact").notNull(),
  message: text("message").notNull(),
  createdAt: created(),
  readAt: at("read_at"),
});

/* ── Ausbau: Zumietung, Crew, Fahrzeuge, Zeiten, Schnittstellen ── */
export const subrentals = pgTable("subrentals", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").references(() => contacts.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  qty: integer("qty").notNull().default(1),
  cost: integer("cost").notNull().default(0),
  returnBy: date("return_by"),
  state: text("state").notNull().default("angefragt"),
});
export const crew = pgTable("crew", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  email: text("email").notNull().default(""),
  role: text("role").notNull(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  rate: integer("rate").notNull().default(0),
  state: text("state").notNull().default("geplant"),
  token: text("token").notNull().unique(),
});
export const vehicles = pgTable("vehicles", {
  id: id(),
  name: text("name").notNull(),
  plate: text("plate").notNull().default(""),
  payloadKg: integer("payload_kg"),
  volumeL: integer("volume_l"),
  inspectionDue: date("inspection_due"),
});
export const vehicleBookings = pgTable("vehicle_bookings", {
  id: id(),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  driver: text("driver").notNull().default(""),
});
export const timeEntries = pgTable("time_entries", {
  id: id(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  startedAt: at("started_at").notNull(),
  endedAt: at("ended_at"),
  pauseMin: integer("pause_min").notNull().default(0),
  note: text("note").notNull().default(""),
});
export const apiTokens = pgTable("api_tokens", {
  id: id(),
  name: text("name").notNull(),
  hash: text("hash").notNull().unique(),
  hint: text("hint").notNull(),
  write: boolean("write").notNull().default(false),
  createdAt: created(),
  lastUsedAt: at("last_used_at"),
});
export const webhooks = pgTable("webhooks", {
  id: id(),
  url: text("url").notNull(),
  secret: text("secret").notNull(),
  events: text("events").array().notNull().default(sql`'{}'`),
  active: boolean("active").notNull().default(true),
  lastStatus: text("last_status"),
  lastAt: at("last_at"),
});
export const webhookQueue = pgTable("webhook_queue", {
  id: id(),
  webhookId: uuid("webhook_id").notNull().references(() => webhooks.id, { onDelete: "cascade" }),
  event: text("event").notNull(),
  payload: jsonb("payload").notNull(),
  tries: integer("tries").notNull().default(0),
  nextAt: at("next_at").notNull().defaultNow(),
  doneAt: at("done_at"),
});
