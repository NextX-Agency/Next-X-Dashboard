# Universal dashboard usability audit and NextX Audio setup

30 November 2026 · Repository baseline `2c08b9a`

Repository `NextX-Agency/Next-X-Dashboard` · Start from `main`

## What to fix first

Put owners in control of the tools their team sees and the defaults those tools use. Use NextX Audio as the first editable preset. Fix the stock location, exchange-rate, and wallet issues in parallel, since they affect records today. Then use the same settings to shorten Add product and bring each business’s daily work to the first screen.

The dashboard supports point-of-sale (POS) transactions, orders, catalog, inventory, purchasing, and finance. The plan assumes one independently configurable installation per business. NextX Audio is the first test case, with staff using phones at the counter or in the stockroom and desktops for catalog and finance work. A second setup should prove the same screens work for a business with different products and daily jobs.

## Feedback from NextX Audio

| Feedback provided | What the audit treats as the requirement |
| --- | --- |
| The attached feedback says SKU is unnecessary, sell price should use the exchange rate and accept SRD or dollars, and weight can stay. | Make SKU optional for staff. Let staff enter the sell price in either SRD or USD and preview the other currency. Keep weight optional in an advanced section. |
| Stock adjustment currently shows only Blaugrond, as reported by the team. | Staff can see and select every eligible active stock location, including one with zero stock for the selected item. The screen must say where the change will be posted. |
| Below zero is unnecessary as a page. | Give staff three everyday states: **Available**, **Low stock**, and **Out of stock**. Give owners a way to investigate discrepancies. |
| USD/SRD should have a switch using a manually entered rate. | Provide an easy-to-find display switch and a clearly labeled owner flow for entering a dated rate. Distinguish display currency, product price currency, and the currency of a payment. |
| Wallets are currently uneditable and some may be unnecessary. | Give owners a safe edit flow and an active-wallet list. Review the actual wallet roster before retiring duplicates. |
| Unused tools make the dashboard harder to run, and the dashboard needs to be universal. | Owners can choose which workflows are used, what appears day to day, and how supported fields and defaults work. The NextX Audio setup is editable. |

The repository fixture labels the reported location **Paramaribo-Noord, Blauwgrond** and also includes **Commewijne Alkmaar** and **Commissaris Thurkowweg 263A**. [Local fixture](../../scripts/rehearsal/visual-seed.sql#L40)

## What owners should be able to adjust

Give owners one **Business setup** area that links to the existing settings for each job. Let them start with a general retail or NextX Audio preset, review it, and change individual settings at any time. A preset supplies starting values. Preview the impact on existing settings before applying one. For an existing installation, start with its current setup so an update does not silently remove staff shortcuts or stop workflows.

| Area | Adjustable settings | Proposed NextX Audio starting point |
| --- | --- | --- |
| Business identity | Name, dashboard and document branding, contact details, supported language and formatting defaults | NextX Audio name and logo. Use the existing contact and receipt details. |
| Tools and workflows | Enable supported features independently where dependencies allow, such as POS, pickup orders, online shop, quote requests, bundles, purchasing, reorder advice, commissions, and recurring expenses. | Put POS, pickup orders, products, and stock first. Review the other features with the owner before changing their current state. |
| Navigation and Overview | Pick the main action and shortcuts, show or hide optional menu items, reorder Overview cards, and set shared starting views for supported roles. | Put Quick sale and Orders & pickup ahead of import and owner reports. Keep exception and setup screens available to the owner. |
| Forms and catalog | Choose which supported fields are shown, under Advanced, or required where the workflow allows. Set labels and hints for configurable fields, default product options, category attributes, and list columns or filters. | SKU optional for staff, weight under Advanced, and audio attributes where useful. Example labels include connector, tuning, microphone, and cable length. |
| Locations, stock, and fulfillment | Manage active stock locations, public pickup locations, defaults per workflow, low-stock thresholds and alerts, and available order channels and fulfillment options. | Show all eligible stock locations, use the three everyday stock states, and offer manual WhatsApp and pickup workflows where enabled. |
| Pricing and payments | Choose supported sales currencies, the default display currency, price policy, active wallets, and the default wallet by method, currency, and location where used. | USD and SRD with a dated manual rate. Show only owner-approved active wallets in new payment choices. |
| Reports and notifications | Choose which reports, status alerts, and summaries appear by default, and who gets optional notifications within their role. | Highlight pickups and low stock for staff. Put reconciliation and owner finance views with the roles that handle them. |
| Staff preferences | Personal shortcuts, list views, density, and display currency within the options available to the role. | Start with team defaults and let staff make their own views easier to use. |

**Hide** changes what appears in everyday views. An enabled tool stays available to permitted staff through a direct link or a list of all tools. **Disable** stops new work for the feature and removes its entry points. Apply those rules in mobile tabs, search and jump results, shortcuts, direct routes, and server actions. Before disabling a feature, show open work, scheduled jobs, and dependencies that need a decision. For example, an owner can hide the Wallets menu while POS still uses the payment wallets it needs. A disabled workflow retains readable history and permitted exports. Give owners a way to re-enable a tool and show them what will resume.

Enforce access and record integrity in the server, independently of what an owner hides. The app still needs the fields and actions required to post safe transactions, keep stable record identifiers, and hold useful audit history. An owner can choose whether staff enter a SKU. The system can still generate and retain an internal identifier. Save configuration changes with the actor and time, and provide a way to undo a bad setup change without touching transactions.

The current release supports USD and SRD and uses USD as the accounting base. Display preferences and optional currencies can be made configurable within that support. Additional currencies, business time zones, or accounting bases need their own compatibility work across reports, receipts, FX, and date boundaries. The current storefronts share a business’s catalog, settings, and books. Hosting several independent businesses in one instance would require explicit tenant isolation. [Currency enum](../../src/server/db/schema/enums.ts#L5) · [FX model](../../src/lib/fx.ts#L4) · [Business date](../../src/lib/business-date.ts#L15) · [Storefront model](../../src/server/db/schema/storefront.ts#L54) · [Current access model](../01-architecture/security.md#L41)

## Must fix

### 1. Stock changes can lose the location

**Current flow.** Inventory offers a location filter and several ways to change stock. The row’s **Adjust** sheet and the product page’s **Adjust stock** sheet submit the item, quantity, and reason without a location. The server accepts a missing location. Some readers assign legacy unlocated movements to the main location. The stock-number shortcut is a count, with a location picker when there are multiple active locations. It starts with the location that holds the most for the item, even when the user opened it from a list filtered to a different location. The full Count stock page uses the active location list. These are several paths with different defaults, so a user can be working on the right product and still post against the wrong place. [Inventory row](../../src/app/(app)/inventory/page.tsx#L360) · [Row adjustment](../../src/components/forms/finance-sheets.tsx#L953) · [Product adjustment](../../src/components/catalog/adjust-sheet.tsx#L99) · [Inline count](../../src/components/catalog/quick-edit.tsx#L248) · [Stock adjustment service](../../src/server/services/stock-adjust.ts#L12)

**Change.** Give **Adjust stock** and **Count stock** distinct labels. Reuse the same active-location choices in both, including locations where the selected item has zero units. Start from an explicit Inventory location when there is one. Otherwise require a choice when more than one location is eligible, and show the name even when there is only one. Show the item, option, location, and before/after count next to the submit action. On the server, require a valid active location for new staff adjustments and check removals against that location inside the write transaction. Keep any legacy no-location handling for historical reads and explicitly supported existing callers. A missing or inactive location needs a clear recovery message. The reported Blaugrond-only case still needs the exact live entry point and an owner-approved list of active locations to confirm its configuration.

### 2. Available stock can disagree with the stock status

**Current flow.** Inventory has a **Below zero** quick view and filter. The **In stock** filter includes low stock. All four filters use total on-hand quantity, even with a location selected. The location filter drops rows with exactly zero at that location. For example, an in-ear monitor (IEM) with five units at Blauwgrond and none at Alkmaar can disappear from Alkmaar’s **Out of stock** results. If customers have reserved all five units, on-hand stock stays at five while staff have zero left to sell. [Inventory status options](../../src/app/(app)/inventory/page.tsx#L57) · [Stock query](../../src/server/queries/lists.ts#L505) · [Quick-view counts](../../src/server/queries/catalog-ops.ts#L70)

**Change.** Base the three NextX Audio staff statuses on units available to sell in the selected location or across all locations. Use one rule for filters, badges, chips, and counts. Zero available is **Out of stock**, one through the configured low-stock threshold is **Low stock**, and anything higher is **Available**. Include sellable variants with zero on hand in local out-of-stock results. Label on-hand, reserved, and available quantities clearly. Hide the Below zero quick view in the NextX Audio preset, send old `?state=over` links to the permitted exception view, and point the existing negative-stock alert to reconciliation. Keep signed ledger values so owners can find and correct discrepancies. Confirm who may approve an oversell. [Negative-stock alert](../../src/server/queries/alerts.ts#L261)

### 3. USD/SRD needs a dependable price and rate workflow

**Current flow.** Add and edit product show **Sell (USD)**. The editor updates the variant’s USD amount and can sync a USD list. POS reads the variant’s USD amount and converts it when the cashier switches to SRD. The public shop reads its assigned price list, so a fixed SRD shop price can differ from what POS computes. **Exchange rates → New rate** is owner-only and stores a dated rate. Its text field accepts a typed comma, while the parser removes commas. In a clean fixture, entering `38,5` as the first rate saved `385` SRD per USD. The Exchange rates form has a confirmation for a large change from an existing rate. The separate Settings form calls the same action without a way to confirm. [Product price field](../../src/components/forms/product-form.tsx#L578) · [USD price sync](../../src/server/services/catalog-rules.ts#L15) · [POS price conversion](../../src/lib/pos/cart.ts#L91) · [Storefront pricing](../../src/server/services/storefront.ts#L268) · [Exchange rates form](../../src/components/forms/finance-rate-sheet.tsx#L15) · [Settings rate form](../../src/components/forms/finance-sheets.tsx#L25) · [Rate parser](../../src/lib/fx.ts#L18)

**Change.** Put the enabled currencies beside the product’s editable **Sell price** and show which value is fixed and which is calculated. For NextX Audio, use **USD / SRD** and add a persistent staff display switch with the active rate, effective date, and a link to Exchange rates. An installation using a single currency can skip the switch. Give Exchange rates and Settings the same rate-entry flow. Show the interpreted value before saving, and accept a supported decimal comma or reject it with a field-level message. Explain when the rate is missing or stale. If the rate changes during checkout, show the new total for confirmation and store the rate actually applied. Keep the sale currency choice and wallet currency explicit in POS. A display change leaves recorded transactions, quotes, and the shop’s currency intact.

**Proposed NextX Audio pricing rule for owner sign-off.** Keep the entered amount fixed in the currency staff selected. With `1 USD = SRD 38.50`, USD 65.00 displays as SRD 2,502.50 before channel-specific rounding. If the rate rises to 40.00, the USD amount stays 65.00 and the SRD amount becomes 2,600.00. A product entered at SRD 2,500 stays SRD 2,500 and goes from USD 64.94 to USD 62.50. Use the existing integer money and FX helpers. Preserve existing fixed public price-list entries until NextX approves which should become rate-linked. Explain any deliberate override where staff quote prices, and give each changed price a clear path through the editor, inline actions, POS, orders, and store reads.

### 4. Wallets need real edit controls and safer retirement

**Current flow.** The Wallets page shows active and inactive wallet cards together, with **Activate** or **Deactivate** as the only per-wallet action. The server has an owner-only update action, but the toggle sends no notes and the update stores absent notes as null. An owner can lose a wallet’s note simply by deactivating it. The page says **Location linked** without naming the location. Automatic wallet selection tries the first active wallet matching currency and method, then falls back to an active wallet of that currency. Extra active wallets can steer a payment into the wrong account. The repository has a script for retiring unused seeded wallets, but the current live roster and script execution are unverified. [Wallets page](../../src/app/(app)/wallets/page.tsx#L22) · [Wallet toggle](../../src/components/forms/wallet-sheets.tsx#L247) · [Owner update](../../src/server/actions/finance-core.ts#L126) · [Default wallet selection](../../src/server/services/posting.ts#L238) · [Seeded-wallet retirement script](../../deploy/vps/retire-seeded-wallets.sql)

**Change.** Give owners **Edit wallet** for fields such as name and notes. Show the wallet currency, actual location, status, and balance. Keep balances derived from ledger entries. Use a dedicated activation action or partial update so toggling status preserves data. Protect currency and other changes that would reinterpret history once a wallet is in use. Put inactive wallets in an archive view. Before retiring a wallet, show its balance and references that still need it, such as automated expenses and payment defaults. Offer a reviewed, reversible archive path that preserves historical links. Confirm the real wallets to keep with the owner. Make an appropriate default visible at payment time, or ask the cashier to choose when the match is ambiguous.

### 5. Business settings stop short of the dashboard people use

Settings already holds the business name, display currency, low-stock threshold, and other business defaults. The logo is fixed to NextX in the wordmark. The sidebar, phone tabs, and Overview shortcuts are defined in code. Catalog saved views stay in one browser. A business can change its name in Settings and still see NextX branding and shortcuts for tools it does not use. [Business settings](../../src/server/db/schema/identity.ts#L47) · [Dashboard wordmark](../../src/components/shell/wordmark.tsx#L5) · [Navigation](../../src/lib/navigation.ts#L51) · [Phone tabs](../../src/components/shell/mobile-nav.tsx#L124) · [Overview shortcuts](../../src/components/overview/quick-actions.tsx) · [Saved views](../../src/components/catalog/saved-views.tsx#L26)

Extend the existing settings with a small set of supported options and reuse the same feature and role rules across navigation, search, Overview, and relevant pages. Put shared defaults in business settings and keep personal choices scoped to the signed-in person or device as appropriate. Apply business rules and role permissions before personal preferences. Keep optional UI controls out of core record validation unless the chosen workflow requires them. Test configuration changes on both an existing install and a clean one.

## Should fix

### 6. Add product asks for back-office details before staff can save

New product marks **Name**, **Code**, **Slug**, **Option**, and **SKU** required. The slug is already suggested from the name, and the first option is prefilled. On a phone, the price is below the first screen and the first three placeholders describe a Wyze camera. Across the blank form, 46 visible inputs, selects, and text areas mix selling with catalog, supplier, and merchandising details. The smart-home section starts collapsed, while Platforms and Protocols are still visible. Keep weight optional. Purchase-order receiving uses it where available to allocate freight. [Product form](../../src/components/forms/product-form.tsx#L417) · [Variant validation](../../src/lib/schemas.ts#L203) · [SKU uniqueness](../../src/server/db/schema/catalog.ts#L232) · [Purchase-order weights](../../src/server/actions/purchase-orders.ts#L180)

In the NextX Audio preset, start with **Product name**, **Category**, and **Sell price**, with a clearly labeled draft save. Preselect a single standard option and reveal extra fields with **Add options**. Suggest code and slug from the name and handle collisions. Read SKU policy from Business setup. When it is optional and left blank, generate a stable unique value on the server. Preserve existing SKU and barcode search and variant IDs. Put weight, cost, and supplier under Advanced for the audio preset. Use generic category fields with editable audio labels and hints. After save, link to the next relevant step, such as adding a photo or finishing a listing for an enabled storefront.

### 7. The first screen gives purchasing more weight than daily counter work

Overview’s header action is **New purchase order**. The page already has a POS summary, **Needs attention**, and a shortcut grid with Quick sale, Orders, Products, and Count stock. At 390 px, Orders and Products are below the first screen, while the bottom navigation puts **Sell** in reach. Staff have to scroll, search, or open the menu to get to pickup orders or product entry. [Overview](../../src/app/(app)/dashboard/page.tsx#L65) · [Overview shortcuts](../../src/components/overview/quick-actions.tsx) · [Shared navigation](../../src/lib/navigation.ts#L52) · [Phone quick links](../../src/components/shell/mobile-nav.tsx#L125)

Let owners choose the first action and shortcut order. Start NextX Audio with **Quick sale**, **Orders & pickup**, **Find or add a product**, and **Stock** for roles that use them. Show pickups due, orders to confirm, and items running low when those workflows are in use. Link each count to its filtered list. Use the same task names in Overview, the sidebar, search, and the phone menu.

### 8. Order handoff takes too much interpretation

The shop and cart open WhatsApp with a prepared message. That action alone does not create a staff order. The dashboard has a separate Quote requests queue, and manual orders already accept **WhatsApp** as a source. On Order detail, the next action lives in a generic menu and the location and reservation fields can show raw IDs. A person packing a KZ bundle needs to see what to pick, from which location, and whether it has been paid. [Cart handoff](../../src/components/store/store-cart-checkout.tsx#L274) · [Quote requests](../../src/app/(app)/quotes/page.tsx#L69) · [Order form source](../../src/components/forms/order-form.tsx#L280) · [Order detail](../../src/app/(app)/orders/%5Bid%5D/page.tsx#L86) · [Order action menu](../../src/components/forms/order-actions.tsx#L65)

Show a clear next action for each order state and put the fulfillment location, exact option, and outstanding amount near the top. Offer a short manual WhatsApp intake flow when the business uses that channel. Reuse the existing order form, check for duplicate entries, and distinguish an enquiry, a confirmed reservation, and a completed sale. Keep payment tracking independent of fulfillment.

### 9. POS can make a compatible product option harder to spot

POS already has search, favorites, product photos, an option picker, and parked carts. Its grouped search matches across the product and all of its variants, so separate search words can match different options. Result tiles primarily show a product name, an option count, and aggregated stock. For an IEM available in more than one tuning or connector, staff still need to open the option list to learn which match has stock. [POS matching](../../src/lib/pos/catalog.ts#L46) · [Product tiles](../../src/components/pos/product-tiles.tsx#L82) · [Option picker](../../src/components/pos/variant-sheet.tsx)

Preserve exact SKU and barcode workflows. Search across the configured category attributes, such as connector for audio or size for apparel. Show the matching option, its price, and its local availability. Keep option details legible from picker to cart, order, and receipt. Check compound searches against a single variant and explain how to recover when there are no matches. Test a lookalike cable and a two-option IEM on a phone before changing tile density.

## Implementation handoff

### Business setup and rollout

Extend the existing business settings and owner save action. Validate choices against supported features and fields. Store the applied values so updates to a preset leave an installation’s saved choices intact. Start with application defaults, apply saved business and role defaults, then apply allowed personal preferences. Permissions and disabled features take precedence. Use those rules in the shell, Overview, search, and the relevant server entry points. [Settings schema](../../src/server/db/schema/identity.ts#L47) · [Settings write action](../../src/server/actions/finance.ts#L751) · [Owner action](../../src/server/actions/client.ts#L125) · [Search endpoint](../../src/app/api/search/route.ts)

Give owners a preview that lists only the fields and workflows affected by a change. Save the setup and its audit entry together. If another owner saved while the preview was open, refresh the preview before applying it. Restore prior settings through the same validation, so applying or undoing an old setup cannot re-enable a tool whose dependencies are no longer available. Keep Business setup and the tools needed to recover from a bad configuration reachable by an owner.

| Tool state | Staff experience | Server behavior |
| --- | --- | --- |
| Shown | Visible in the allowed role’s navigation, shortcuts, and search. | Current permissions apply to reads and writes. |
| Hidden | Absent from daily links and jump suggestions. Authorized users can open a direct link or find it under All tools. | Authorized work continues, including background jobs and dependent workflows. |
| Disabled | New-entry screens explain that the tool is disabled. Authorized history and exports are still available. | Stop new activity through forms, direct actions, public entry points, and jobs that create work. Resolve dependencies before applying the change. |

Apply disabling rules to the feature’s own work. Hiding Wallets leaves POS payment posting available. Disabling recurring expenses stops automatic runs while preserving posted expenses. Before disabling orders with open pickups or reservations, show the affected records and require resolution or an explicit supported way to finish existing work. Keep refunds, voids, and corrections available to the permitted roles for transactions already posted. Check the affected jobs, exports, and public routes for each feature before adding a toggle. [Recurring expenses job](../../src/app/api/cron/recurring-expenses/route.ts) · [Reorder job](../../src/app/api/cron/reorder/route.ts) · [Exports](../../src/app/api/export/route.ts) · [Public cart quote](../../src/app/api/v1/storefront/cart/quote/route.ts)

### Data and workflow rules

| Workstream | Implementation contract |
| --- | --- |
| Stock locations | List active locations independently of where a variant already has movements. Keep the selected location visible in the adjustment, count preview, and result. Recheck the active location and current stock on save. If a count changed since the form opened, show the latest quantity and ask staff to review the difference. Correct stock through movements and keep historical location links. |
| Availability | Use the same stock and reservation rules for the list, row labels, counts, and filters. Count active holds for the same location or the same all-location scope. Show available-to-sell as zero when the signed quantity is negative, and expose the signed difference in reconciliation. Keep existing oversell policy until the owner approves a change. |
| Sell price and exchange rate | Store the entered amount and currency for a rate-linked price. Use the effective manual rate for the other amount. Round at the existing channel boundary and state the rounded charge on the checkout screen. Check the current rate at submission. If the customer-facing charge changes, show the revised charge before posting. Preserve fixed price-list overrides and read posted transactions from their saved amount, currency, and rate. |
| Wallets and posting | Save editable wallet details separately from active status. Preserve wallet IDs and history. Ask staff to select a wallet when more than one eligible wallet matches and there is no configured default. Check wallet currency and active status when posting. Explain which payment defaults, schedules, and active obligations would be affected by retirement. |
| Catalog and fulfillment | Keep variant IDs and existing SKUs stable across settings changes. Generate a unique internal SKU on the server when staff leave an optional SKU blank. Apply required-field settings to the relevant create, edit, import, or publish action. Keep existing products editable when a setting changes and explain which new fields are required before the next affected action. Use human-readable location and option names in orders and pick lists. |

Start with the server actions that already own these writes. Check their dashboard readers, storefront price readers, and cache invalidation so a saved change shows up where staff expect it. [Stock adjustment](../../src/server/actions/products.ts#L430) · [Stock count](../../src/server/actions/stock-count.ts#L75) · [Exchange-rate write](../../src/server/actions/finance.ts#L695) · [Product creation](../../src/server/actions/products.ts#L94) · [Order completion](../../src/server/actions/orders.ts#L334) · [Public cache invalidation](../../src/server/actions/client.ts#L101)

### Owner decisions before applying the preset

Review the location that staff select from each stock entry point, the approved stock and public pickup locations, which tools NextX uses, and who can resolve stock discrepancies. Record the actual wallets, currency and payment defaults, fixed shop prices, and who maintains the exchange rate. Use explicit fixture values for these decisions during development. Have the owner confirm the production values before applying the preset to existing records and workflows.

## How to validate the redesign

Use short staff sessions built around real jobs. Time each task on the current build first. Record whether each person finishes unaided, where they hesitate, and whether they select the wrong location, wallet, or item.

| Task | Proposed result |
| --- | --- |
| Add a one-option DAC on a phone | Save the draft in under 90 seconds with no typed SKU or weight. Find the saved draft again. |
| Quote a USD price in SRD and an SRD price in USD | State the chosen currency, alternate amount, and rate correctly. Verify an existing receipt after a new rate is entered. |
| Add a unit at an active location with zero stock | Find the location, preview the change, and verify that only its quantity moves. Try a removal that exceeds its local stock. |
| Confirm an IEM pickup and sell another unit at the counter | Choose the right option, see what is already reserved, and find the next pickup step without a walkthrough. |
| Update and retire a test wallet | Rename it, retain its notes and history, and verify it stays out of new payment choices after retirement. |
| Configure an apparel retailer on the same build | Set its own name and logo. Use size and color, require typed SKUs, and sell in-store at one location in USD. Disable the public shop and quotes, then check checkout and inventory. |
| Hide then disable a tool with history | Hiding it removes everyday links and preserves permitted direct access. Disabling it stops new work, preserves history, and identifies open dependencies. Re-enabling restores the expected entry points. |
| Change the team setup | An owner can preview, apply, and undo a change. Check the same business defaults on phone and desktop. Staff and viewers see only allowed actions, and staff preferences survive reload within their chosen scope. |

### Regression cases to automate

| Case | Pass condition |
| --- | --- |
| Apply a preset to populated settings | Preview names the changed fields. Cancel writes nothing. Apply records the change. Undo restores the prior setup. Two owners editing the same settings cannot silently overwrite each other’s changes. |
| Hide or disable a feature | Check desktop, phone, search, a saved URL, relevant writes, and any scheduled entry point. Hide keeps permitted work operational. Disable blocks new work and keeps authorized history and exports usable. |
| Count or adjust at zero stock | From a filtered location, add one unit to an item stocked elsewhere. Check the saved location and both location balances. Test a deactivated location and two overlapping counts. |
| Stock threshold and active holds | With a threshold of two, test zero, one, two, and three sellable units. Test that a reservation for the last unit changes the badge, filter result, and count together. |
| Manual rate update | Check decimal inputs, future-dated and stale rates, and a rate change during an open checkout. Verify that a previously posted receipt and its ledger amounts are unchanged after the update. |
| Wallet edit and archive | Rename a wallet, preserve its note during a status change, and attempt to archive a wallet used by a payment default or schedule. Verify the archived wallet is unavailable for new payments and its old entries are still readable. |
| Audio and retail product entry | Save a NextX Audio draft without a typed SKU or weight. Confirm a generated SKU stays stable after edits. Require a typed SKU in the retail setup and search for a matching size and color on the same variant. |

Run `pnpm typecheck`, `pnpm lint`, and `pnpm test`. Run relevant Playwright suites in an isolated local fixture and add coverage for the cases above that the existing suites miss. The dashboard, POS, and purchasing suites that write data require a localhost `E2E_BASE_URL` and `E2E_DISPOSABLE_DB=1`. Capture the expected and actual result for each new test, including the data check when a flow posts stock or money. [Test commands](../../package.json#L14) · [Local Playwright configuration](../../playwright.config.ts) · [Existing dashboard journeys](../../tests/e2e/dashboard-local.spec.ts) · [Existing POS journeys](../../tests/e2e/pos.spec.ts)

Exercise phone and desktop layouts in light and dark, at least 390 px and 1440 px, plus the 320 CSS px reflow check. Walk the key forms with keyboard only and an actual phone keyboard. Check visible focus, named controls, status text, error recovery, and accessible target size. On frequently used touch actions, aim for roughly 44 px controls where the layout allows. [W3C reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) · [W3C focus visibility](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) · [W3C target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

## What the audit verified

The audit used the checked-out source and a Chromium owner session in a disposable local fixture. The local sign-in shim was pointed at an isolated database port in a scratch copy. Overview, Add product, Inventory, Count stock, Wallets, Exchange rates, Orders, Quote requests, and POS loaded at 390 px and 1440 px without page-level horizontal overflow in the checked states. Earlier browser reports describe separate runs. [Prior UX pass](../UX_IMPROVEMENT_2026-11-11.md) · [Prior user acceptance testing](../UAT_REPORT_2026-11-08.md)

| Check | Local result |
| --- | --- |
| Inventory location | All three fixture locations appeared in Count stock. Opening the inline count from Blauwgrond selected Alkmaar for a fixture IEM. Saving a separate Inventory adjustment from the same filtered page wrote a movement with a null location. The Product detail adjustment also had no location control. |
| Inventory status | The Below zero chip opened a dedicated filter. The fixture IEM with zero stock at Thurkowweg was missing from Thurkowweg’s Out of stock results. |
| Currency and product entry | The required blank SKU failed browser validation. Sell price was labeled USD. The saved exchange-rate record confirmed `38,5` became `385`. |
| Wallets | Eight seeded wallet cards appeared with no edit action. Deactivating a test wallet set its saved note to null. |
| Existing Playwright flows | Three passed. USD cash sale and undo, SRD cash sale and undo, and purchase-order receipt with the expected stock increase. |
| Unit tests | 767 passed. Five optional database integration tests were skipped on the repository run. |

Some local fixture photos were missing, so the browser checks did not validate product imagery. The production configuration, deployed build, real sign-in, and staff and viewer sessions were outside this verification. The sample does not establish the real wallet roster or explain the reported one-location view. The added configuration findings come from source review. The alternate retail setup and configuration acceptance tasks are for the implementation phase.

## Building from a cloud checkout

Connect the GitHub repository `NextX-Agency/Next-X-Dashboard` to the build session and start from `main`. Use the repository root as the working directory, read `AGENTS.md`, and put implementation changes on a working branch based on `main`. The connected repository supplies the application source, fixtures, and tests. The prompt at the end gives the build agent ownership through production deployment and live verification.

The project pins Node.js 24 and pnpm 10.15.1. From the repository root, run the dependency install and code checks. [Project scripts and versions](../../package.json#L5)

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
```

For authenticated browser and write tests, use a disposable Postgres database in the runner and loopback URLs. The existing rehearsal guard expects `127.0.0.1:55432/nextly_migration_rehearsal` with `NEXTLY_LOCAL_REHEARSAL=1`. Create the rehearsal roles, apply the auth compatibility SQL, run migrations, and load `visual-seed.sql`. Use the fixture owner ID from that SQL as `NEXTLY_LOCAL_REHEARSAL_AUTH_USER_ID`. The current rehearsal wrappers call PowerShell or `psql.exe`. On Linux, use that runner’s native PostgreSQL tools for the same steps. Keep the rehearsal guard in place and use fixture settings and local endpoints in the build session. [Rehearsal setup](../NEXTX_DASHBOARD_2_0_GUIDE.md#12-the-local-rehearsal-database) · [Connection guard](../../src/lib/env.ts#L91) · [Auth fixture](../../scripts/rehearsal/auth-compat.sql) · [Seeded owner](../../scripts/rehearsal/visual-seed.sql#L168)

With the seeded database and app running at `127.0.0.1:3100`, run the relevant Playwright suites in a separate shell. If database or browser setup is blocked by the runner, complete the checks it supports and report the missing prerequisite. [Playwright configuration](../../playwright.config.ts)

```bash
pnpm exec playwright install chromium
E2E_DISPOSABLE_DB=1 E2E_BASE_URL=http://127.0.0.1:3100 \
  pnpm exec playwright test --project=public dashboard-local pos purchasing-local
```

## Production release from the build session

Confirm the active production app, its deployment mechanism, and the currently running revision before pushing a release. The repository describes an older legacy cutover and labels `deploy-pinned.sh` as staging-only. Check the connected deployment configuration for current evidence. If the live app is still the legacy system and launching this build would require an import, DNS change, or retirement of the old app, follow the separate cutover runbook. A normal app release covers the confirmed production target. [Deployment guide](../NEXTX_DASHBOARD_2_0_GUIDE.md#13-deploying-to-staging-owner-on-the-vps) · [Production cutover runbook](../NEXTX_PRODUCTION_CUTOVER.md) · [Staging script](../../deploy/vps/deploy-pinned.sh#L2)

Before releasing, run the production build and the relevant checks on the release revision or artifact. Rehearse any required schema migration on an isolated copy, verify a recent backup and usable recovery path, and record the last healthy deployed revision. Keep existing settings, fixed prices, and wallet assignments as the default on upgrade. Ship owner-controlled settings for unresolved business choices so those choices can be made after release. For example, leave fixed public prices in place and leave rate-linked prices available as an opt-in. Apply the approved defaults to the test fixtures during verification.

As soon as checks pass, land the verified changes on `main` through the repo’s normal branch rules. If the push triggers a production deploy, follow that run. Otherwise invoke the existing production deploy integration using credentials already provisioned to the runner or deployment platform. Confirm the deployment dashboard reports the expected revision, then verify HTTP 200 and `status: ready` from `/api/health` and read-only smoke checks for the public shop and staff routes the release affects. Use a disposable database for tests that create payments, orders, or stock movements. [Live health route](../../src/app/api/health/route.ts)

Keep monitoring until the rollout is healthy or an actual blocker prevents further work. If health or smoke checks fail, diagnose the release and retry recoverable failures. Roll back to the last healthy app revision when the runbook confirms it is compatible with the current schema, then verify recovery. Use the documented migration recovery path if the previous app cannot run with the current schema. Report the pushed SHA, deployed SHA, live URL, and verification outcome, or name the exact missing permission, failed check, or cutover dependency. Never report the Git push alone as a live release.

## Implementation checklist

### First release

- [ ] Add owner-managed Business setup using the existing settings. Keep existing installations on their current configuration until an owner applies changes. Provide an editable NextX Audio preset and a general retail preset.
- [ ] Define supported tool dependencies and the difference between hiding and disabling. Use the same rules for navigation, mobile tabs, search, Overview, direct access, and server actions. Preserve history, exports, and transactions.
- [ ] Let owners preview and undo setup changes. Test overlapping edits, preset reapplication, and re-enabling with open tasks, scheduled work, and financial dependencies.
- [ ] Reproduce the Blaugrond-only report in the exact staff entry point with the approved location roster.
- [ ] Fix both stock adjustment sheets and align the inline and full count flows. Test all active locations, zero at a location, a deactivated location, and a concurrent stock change.
- [ ] Use Available, Low stock, and Out of stock consistently in the NextX Audio staff views. Test zero rows, holds, thresholds, old below-zero links, and the owner exception view.
- [ ] Add a display and per-variant price currency choice using the installation’s enabled currencies. Show the manual rate and effective date when relevant. Share rate entry between Exchange rates and Settings. Handle missing, stale, and changed rates, including comma input.
- [ ] Verify the chosen fixed-price behavior in editor, inline price, POS, checkout, and order flows. Review existing public price lists before switching any item to a rate-linked price.
- [ ] Add owner wallet editing and a safe archive/restore flow. Verify notes survive activation changes and archived wallets cannot receive new payments.
- [ ] Audit real wallet defaults before retiring any duplicates. Verify balances, historical documents, and active dependencies.

### Next release

- [ ] Make product fields, requirements, and category attributes configurable. Set SKU optional and weight under Advanced for NextX Audio. Generate a stable internal SKU when optional and blank.
- [ ] Make branding, Overview actions and cards, navigation order, report and alert preferences, and personal views configurable. Check consistent labels across desktop and phone navigation.
- [ ] Make fulfillment location, payment state, exact option, and next order action easy to find. Verify a manual WhatsApp order with the channel enabled and an order with the channel disabled.
- [ ] Search the configured option fields. Verify audio options with an IEM, DAC, cable, and bundle and apparel options with size and color.
- [ ] Run the existing checks plus targeted regressions in an isolated database. Test owner, staff, and viewer access. Verify both business setups on the same build and record the acceptance results before rollout.

### Production release

- [ ] Confirm the active production target and release mechanism. Verify the production build, any schema migration, and the recovery path before an auto-deploying push.
- [ ] Land the verified release on `main` and start production deployment immediately. Confirm the live revision and read-only smoke checks before marking the release complete.

## Copy-paste implementation prompt

```text
Own the job from implementation through live production verification. You are authorized to land the verified release on main and deploy it to the confirmed NextX production application as soon as the checks pass. Keep working through routine decisions, fixes, retries, and monitoring without asking for a separate release confirmation. Use existing GitHub branch rules and approved deployment access.

Work in the root of NextX-Agency/Next-X-Dashboard. Start from main on a working branch. Read AGENTS.md and docs/audits/2026-11-30-nextx-audio-dashboard-usability-audit.md. Build one configurable dashboard with editable NextX Audio and general retail presets. Use the audit’s handoff, regression cases, and checklist. Reuse current settings, forms, variant IDs, and server actions. Preserve existing installations’ settings on upgrade.

Add an owner-managed Business setup for supported modules, navigation, Overview actions and cards, branding, form fields, category attributes, locations, fulfillment, stock thresholds, pricing, wallet defaults, reports, and notifications. Give staff personal view preferences within their role. Use a shared source for visibility and availability so sidebar, phone tabs, search, home shortcuts, direct routes, and write actions agree. Hiding a tool changes discovery. Disabling it stops new work for that feature, shows affected workflows before saving, and preserves permitted history and exports. Keep server authorization, required transaction data, and audit history enforced. Record and allow reversal of setup changes.

Fix both stock adjustment sheets and align count flows. Carry the current location into the form and validate removals against that location on the server. Include active locations with zero stock for the selected item. Use one availability rule across the NextX Audio staff views. Keep a reconciliation path for signed stock discrepancies and retain historical movements.

Let staff view or enter prices in the currencies the business enables. For NextX Audio, use USD and SRD with a dated manual exchange rate. Show the interpreted rate and effective date. Verify decimal input, conversion, and rounding. Implement the entered-currency pricing rule for opt-in use while preserving fixed public prices and posted snapshots. Add safe wallet editing and archive/restore. Preserve the live location roster, current wallet assignments, and oversell policy unless the owner has already approved replacements. Ship the controls so unresolved rollout choices stay editable after deployment.

Keep weight under Advanced and SKU optional in the audio preset, with a stable internal SKU when left blank. Let another business require a typed SKU and choose its own category attributes. Configure the Overview around enabled tasks and show the next action, readable location, and exact option on orders. Offer WhatsApp intake where enabled. Keep the existing single-business setup per installation and use the currencies the ledger supports.

Run typecheck, lint, unit tests, the production build, and relevant Playwright flows. Use a disposable fixture database for test writes. Verify NextX Audio and a single-location USD-only apparel setup on the same build. Confirm that disabled tools cannot create work, authorized history remains accessible, and re-enabling restores access. Test desktop, phone, keyboard, and owner, staff, and viewer paths. Use available CI or an isolated runner if the cloud session lacks a test prerequisite.

Follow the audit’s production release steps. Confirm the real production target and deployment mechanism, rehearse required migrations, and record the last healthy revision and recovery path before landing changes. When checks pass, land the release on main and deploy immediately. Follow the auto-deploy if configured or trigger the existing production mechanism using provisioned access. Treat a legacy import, DNS cutover, or legacy shutdown as a separate operation. Keep watching until the expected revision is live, /api/health reports ready, and read-only smoke checks pass. If it fails, diagnose and retry or restore the previous compatible revision according to the release runbook. Report the commit, live URL, deployed revision, and check results. If a required approval, missing access, incompatible migration, or failed check actually blocks release, finish the independent work and identify the exact blocker.
```
