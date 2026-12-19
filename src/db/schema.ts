import { pgTable, serial, text, real, doublePrecision, timestamp, jsonb } from "drizzle-orm/pg-core";

export const scans = pgTable("scans", {
  id: serial("id").primaryKey(),
  mode: text("mode").notNull().default("live"),
  symbol: text("symbol").notNull(),
  timeframe: text("timeframe").notNull().default("H1"),
  direction: text("direction").notNull(),
  verdict: text("verdict").notNull().default("TRADE"),
  confidence: real("confidence").notNull(),
  entry: doublePrecision("entry").notNull(),
  sl: doublePrecision("sl").notNull(),
  tp1: doublePrecision("tp1").notNull(),
  tp2: doublePrecision("tp2").notNull(),
  tp3: doublePrecision("tp3").notNull(),
  rr: real("rr").notNull(),
  orderType: text("order_type").notNull(),
  orderPrice: doublePrecision("order_price").notNull(),
  analysis: text("analysis").notNull().default(""),
  rationale: text("rationale").notNull().default(""),
  factors: jsonb("factors").$type<unknown>().default(null),
  indicators: jsonb("indicators").$type<unknown>().default(null),
  vision: jsonb("vision").$type<unknown>().default(null),
  imageData: text("image_data"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ScanRow = typeof scans.$inferSelect;
export type NewScanRow = typeof scans.$inferInsert;
