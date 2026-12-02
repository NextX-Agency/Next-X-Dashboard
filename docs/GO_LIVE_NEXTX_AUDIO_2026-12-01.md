# Putting the NextX Audio dashboard live

Last updated 1 December 2026.

## Where things stand

- `main` holds every usability change from 30 November and 1 December. They are pushed but not live yet.
- Vercel production still deploys branch `nextx-dashboard-2.0`, which stops at `a0c3ebc` (9 November), so the live dashboard is still that older build.
- I couldn't deploy it myself. This session had no Vercel token and no access to the production Supabase project, so the steps below need someone who has both.

## Steps, in this order

1. Back up production: take a Supabase backup or snapshot first.
2. Apply the two new migrations to production Supabase. Both are additive: they add columns and tables and change no existing data.
   - `src/server/db/migrations/0049_business_setup.sql`: the saved business setup (which tools show, the Overview shortcuts, the catalog options).
   - `src/server/db/migrations/0050_variant_price_currency.sql`: lets a product option keep its price fixed in SRD.

   Run `pnpm db:migrate` with `DATABASE_URL` pointing at production, or paste the two files into the SQL editor in order. Then check that `drizzle.__drizzle_migrations` lists them. While you're there, confirm `0048_member_privilege_guard` is listed too. It shipped with the 9 November build, but I couldn't check that it was applied.
3. Bring the release branch up to `main`:

   ```
   git fetch origin
   git checkout nextx-dashboard-2.0
   git merge --ff-only origin/main
   git push origin nextx-dashboard-2.0
   ```

   If `--ff-only` refuses, someone committed to the release branch directly. Merge normally and look at what they changed. Alternatively, switch Vercel's production branch to `main` in Project Settings → Git.
4. Let Vercel build and promote it. Watch the build log. If the build fails, the old deployment keeps serving, so nothing breaks while you look.
5. Smoke test on a phone: do one quick sale in SRD, log one expense, count one product and open Wallets. The setup needs no seeding: a business with no saved setup gets the NextX Audio defaults.

If something goes wrong after the promote, use Vercel's "Instant rollback" to the 9 November deployment. Leave the two migrations in place. The old build ignores the new columns.

## What changed for staff

### Selling
- The dashboard starts on the NextX Audio setup: Quick sale is the main action, and the Overview shortcuts are sale, orders, products, add product, count stock and inventory. On a phone the shortcuts come first.
- The payment screen has the SRD/USD switch, so the cashier can change currency without going back to the cart.
- The sales list shows what each sale was charged in (SRD), with the USD value beside it.
- You can add a new customer from the order form's customer picker without leaving the order.
- Pick lists on an order are readable on a phone.

### Products and stock
- Product lists show each product's SRD price under the USD price.
- Add product hides the Default, move and remove controls until a product has a second option. The SRD/USD price picker is readable.
- Count stock has a "Matches the books (10)" button for the usual case where the shelf agrees with the system.
- Inventory rows on a phone are shorter.

### Money
- Log expense: the form stops on the classification field before submitting, instead of the server rejecting it at the end. The empty-page button no longer opens two copies of the form. Rows show the SRD that was paid.
- Wallets are grouped by currency with a total for each, and the most-used currency comes first. The cash drawer is near the top instead of seventh.

### Everywhere
- The sidebar keeps Sell, Products, Stock and Money open, and it remembers what you open or close.
- Customer rows on a phone show only the details that exist.

## Left as it was, on purpose

- New product prices and WhatsApp orders still start in USD. Whether they should start in SRD is your call. The price field already shows the conversion (for example "≈ SRD 96,250.00") so a slip is easy to spot.
- An order's pickup location still has to be chosen, because the business has more than one.
- Every change was tested in a browser against a disposable local database. Nothing was tried against production data.
