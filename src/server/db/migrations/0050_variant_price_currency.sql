ALTER TABLE "product_variants" ADD COLUMN "price_currency" "currency_code" DEFAULT 'USD' NOT NULL;--> statement-breakpoint
ALTER TABLE "product_variants" ADD COLUMN "price_entered_cents" bigint;