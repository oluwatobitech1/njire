// Typed view of the tables created in db/migrations, which stay the source of truth.
// tests/schema.test.ts fails if the two ever differ.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  date,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const embedding = customType<{ data: number[]; driverData: string }>({
  dataType: () => "vector",
  toDriver: (value) => JSON.stringify(value),
  fromDriver: (value) => JSON.parse(value) as number[],
});

export const approvalStatus = pgEnum("approval_status", ["pending", "approved", "declined", "expired", "cancelled"]);
export const approvalType = pgEnum("approval_type", ["send_bank_details", "discount", "custom_price", "large_order", "promise", "payment_instructions"]);
export const channelStatus = pgEnum("channel_status", ["disconnected", "connected", "token_expired"]);
export const channelType = pgEnum("channel_type", ["web", "whatsapp", "instagram"]);
export const conversationMode = pgEnum("conversation_mode", ["ai", "human", "waiting_approval"]);
export const customerEventKind = pgEnum("customer_event_kind", ["birthday", "anniversary", "payday", "other"]);
export const followUpStatus = pgEnum("follow_up_status", ["scheduled", "sent", "replied", "cancelled", "failed", "paused"]);
export const jobState = pgEnum("job_state", ["created", "retry", "active", "completed", "cancelled", "failed"]);
export const memberRole = pgEnum("member_role", ["owner", "staff"]);
export const messageDirection = pgEnum("message_direction", ["in", "out"]);
export const messageSender = pgEnum("message_sender", ["customer", "agent", "staff"]);
export const orderStatus = pgEnum("order_status", ["draft", "awaiting_payment", "paid", "in_fulfilment", "delivered", "cancelled"]);
export const outboundChannel = pgEnum("outbound_channel", ["web", "whatsapp", "instagram", "email"]);
export const outboundKind = pgEnum("outbound_kind", ["chat_reply", "customer_notice", "approval_request", "approval_reminder", "fulfilment_alert", "follow_up"]);
export const outboundStatus = pgEnum("outbound_status", ["queued", "sending", "sent", "delivered", "read", "failed", "unknown", "cancelled"]);
export const paymentMethod = pgEnum("payment_method", ["paystack", "bank_transfer"]);
export const paymentStatus = pgEnum("payment_status", ["pending", "confirmed", "failed", "abandoned", "review"]);
export const reservationStatus = pgEnum("reservation_status", ["active", "sold", "released"]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull().default(""),
    phone: text("phone"),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    category: text("category"),
    city: text("city"),
    address: text("address"),
    timezone: text("timezone").notNull().default("Africa/Lagos"),
    openingHours: jsonb("opening_hours").notNull().default({}),
    agentSettings: jsonb("agent_settings").notNull().default({}),
    moneyRules: jsonb("money_rules").notNull().default({}),
    onboardingStep: smallint("onboarding_step").notNull().default(1),
    liveAt: timestamp("live_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const memberships = pgTable(
  "memberships",
  {
    workspaceId: uuid("workspace_id").notNull(),
    userId: uuid("user_id").notNull(),
    role: memberRole("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] })],
);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    purpose: text("purpose").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const deliveryZones = pgTable(
  "delivery_zones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    name: text("name").notNull(),
    feeKobo: bigint("fee_kobo", { mode: "number" }).notNull(),
    deliveryTime: text("delivery_time"),
  },
);

export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    detailsEncrypted: text("details_encrypted").notNull(),
    lastFour: text("last_four").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const channels = pgTable(
  "channels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    type: channelType("type").notNull(),
    externalId: text("external_id").notNull(),
    tokenEncrypted: text("token_encrypted"),
    settings: jsonb("settings").notNull().default({}),
    status: channelStatus("status").notNull().default("disconnected"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    category: text("category"),
    priceKobo: bigint("price_kobo", { mode: "number" }).notNull(),
    minPriceKobo: bigint("min_price_kobo", { mode: "number" }).notNull(),
    imageUrl: text("image_url"),
    active: boolean("active").notNull().default(true),
    embedding: embedding("embedding"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    discountLimit: jsonb("discount_limit"),
  },
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    productId: uuid("product_id").notNull(),
    name: text("name").notNull().default("Default"),
    stock: integer("stock"),
    active: boolean("active").notNull().default(true),
  },
);

export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    sourceType: text("source_type").notNull(),
    source: text("source").notNull(),
    text: text("text").notNull(),
    embedding: embedding("embedding"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    name: text("name"),
    phone: text("phone"),
    location: text("location"),
    summary: text("summary").notNull().default(""),
    optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    email: text("email"),
    marketingConsentAt: timestamp("marketing_consent_at", { withTimezone: true }),
    marketingConsentSource: text("marketing_consent_source"),
    erasedAt: timestamp("erased_at", { withTimezone: true }),
  },
);

export const customerIdentities = pgTable(
  "customer_identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    channelType: channelType("channel_type").notNull(),
    externalId: text("external_id").notNull(),
  },
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    channelId: uuid("channel_id").notNull(),
    mode: conversationMode("mode").notNull().default("ai"),
    summary: text("summary").notNull().default(""),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    direction: messageDirection("direction").notNull(),
    sender: messageSender("sender").notNull(),
    content: text("content").notNull().default(""),
    media: jsonb("media"),
    externalId: text("external_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const customerFacts = pgTable(
  "customer_facts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    type: text("type").notNull(),
    value: text("value").notNull(),
    sourceMessageId: uuid("source_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    conversationId: uuid("conversation_id"),
    status: orderStatus("status").notNull().default("draft"),
    subtotalKobo: bigint("subtotal_kobo", { mode: "number" }).notNull(),
    discountKobo: bigint("discount_kobo", { mode: "number" }).notNull().default(0),
    deliveryKobo: bigint("delivery_kobo", { mode: "number" }).notNull().default(0),
    totalKobo: bigint("total_kobo", { mode: "number" }).notNull(),
    paymentMethod: paymentMethod("payment_method"),
    delivery: jsonb("delivery").notNull().default({}),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    reference: text("reference").notNull().default(sql`new_order_reference()`),
    expectedDeliveryDate: date("expected_delivery_date"),
  },
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    orderId: uuid("order_id").notNull(),
    variantId: uuid("variant_id").notNull(),
    productName: text("product_name").notNull(),
    variantName: text("variant_name").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceKobo: bigint("unit_price_kobo", { mode: "number" }).notNull(),
  },
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    orderId: uuid("order_id").notNull(),
    method: paymentMethod("method").notNull(),
    status: paymentStatus("status").notNull().default("pending"),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
    providerReference: text("provider_reference"),
    confirmedBy: uuid("confirmed_by"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    currency: text("currency").notNull().default("NGN"),
    receivedKobo: bigint("received_kobo", { mode: "number" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    failureReason: text("failure_reason"),
  },
);

export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    orderId: uuid("order_id"),
    type: approvalType("type").notNull(),
    details: jsonb("details").notNull(),
    status: approvalStatus("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    decidedBy: text("decided_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    offerExpiresAt: timestamp("offer_expires_at", { withTimezone: true }),
    counterGoodsKobo: bigint("counter_goods_kobo", { mode: "number" }),
    decidedByContactId: uuid("decided_by_contact_id"),
    decidedByUserId: uuid("decided_by_user_id"),
  },
);

export const followUps = pgTable(
  "follow_ups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    runAt: timestamp("run_at", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    draft: text("draft").notNull(),
    status: followUpStatus("status").notNull().default("scheduled"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    eventId: uuid("event_id"),
    channel: outboundChannel("channel"),
    dedupeKey: text("dedupe_key"),
  },
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    model: text("model").notNull(),
    toolCalls: jsonb("tool_calls").notNull().default([]),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costKobo: numeric("cost_kobo", { precision: 14, scale: 4 }).notNull().default("0"),
    latencyMs: integer("latency_ms"),
    outcome: text("outcome").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const usageEvents = pgTable(
  "usage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    type: text("type").notNull(),
    count: integer("count").notNull().default(1),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    workspaceId: uuid("workspace_id").primaryKey(),
    plan: text("plan").notNull().default("trial"),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }).notNull().default(sql`(now() + '14 days'::interval)`),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    target: text("target"),
    details: jsonb("details").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const customerEvents = pgTable(
  "customer_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    kind: customerEventKind("kind").notNull(),
    label: text("label"),
    month: smallint("month").notNull(),
    day: smallint("day").notNull(),
    year: smallint("year"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    sourceMessageId: uuid("source_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const stockReservations = pgTable(
  "stock_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    variantId: uuid("variant_id").notNull(),
    orderId: uuid("order_id").notNull(),
    quantity: integer("quantity").notNull(),
    status: reservationStatus("status").notNull().default("active"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const outboundMessages = pgTable(
  "outbound_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    kind: outboundKind("kind").notNull(),
    channel: outboundChannel("channel").notNull(),
    recipient: text("recipient").notNull(),
    payload: jsonb("payload").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    status: outboundStatus("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    providerMessageId: text("provider_message_id"),
    error: text("error"),
    customerId: uuid("customer_id"),
    orderId: uuid("order_id"),
    approvalId: uuid("approval_id"),
    followUpId: uuid("follow_up_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
);
