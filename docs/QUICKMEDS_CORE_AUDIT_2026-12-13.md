# QuickMeds core application audit and implementation

Date: 13 December 2026. Scope: existing repository, core e-pharmacy reliability, service truthfulness, dependency security, and customer/pharmacy browser verification.

## Phase 1 — Existing architecture and environment

The project is an existing React 18 application with Vite, React Router, Axios, shared CSS design tokens, and lazy-loaded pages. Express provides REST APIs; Mongoose connects to MongoDB; Socket.IO supplies updates with customer polling fallback. Vercel serves `client/dist` and the `api/index.js` serverless entry. The original blue branding and top SOS control are retained.

Authentication uses bcrypt password hashes and signed JWTs with issuer, audience, expiry and token-version checks. Backend middleware enforces CUSTOMER, PHARMACY, ADMIN, DELIVERY_PARTNER and DOCTOR roles. Sensitive inventory and order writes require authenticated, authorized actors. Order, prescription and delivery mutations reuse MongoDB transactions.

The configured database name is `medirush`. A read-only connection attempt failed with `ECONNREFUSED`; live collection contents, quantities and orphan counts could not be verified. No configured-database writes, seeds, migrations or credential changes were performed. The collection names below are verified from the existing Mongoose models, not a claim about the inaccessible production database.

| Area | Existing collections |
| --- | --- |
| Identity and locations | `users`, `addresses`, `pharmacies`, `deliverypartners`, `doctors` |
| Catalog and inventory | `medicines`, `pharmacyinventories`, `inventoryactivities`, `promotions` |
| Commerce | `carts`, `orders`, `reviews`, `billingintegrations`, `webhookevents` |
| Medical documents | `prescriptions`, `prescriptionfiles` |
| Other healthcare | `consultations`, `labtests`, `labbookings`, `collectionslots`, `medicinereminders`, `cycletrackers` |
| Operations | `notifications`, `auditlogs`, `researchsurveys` |

No replacement project or duplicate inventory collection was created. `PharmacyInventory.pharmacyId` references `pharmacies`, and `medicineId` references `medicines`.

## Audit findings and implemented corrections

| Finding | Correction | Verification |
| --- | --- | --- |
| A price-only inventory update added the existing quantity again, doubling stock | Non-quantity edits add zero units; stock, expiry and price metadata are preserved unless explicitly edited | API regression verifies unchanged quantity and zero audit delta |
| Concurrent manual/import updates could overwrite each other's quantities | Transactional writes, optimistic concurrency, initial-insert retry and transactional activity logs | Four concurrent additions all preserved; invalid multirow import rolls back |
| CSV parsing turned zero/missing quantity into ten units and invented future expiry dates | Preserve zero; require a valid integer quantity; no synthetic expiry or arbitrary price | CSV regression; new incomplete stock remains non-purchasable |
| Inventory availability toggle was ignored | Validated explicit availability is applied; expired inventory remains blocked | Disable and expired-stock tests |
| Routing ignored delivery capability, daily closure and each store's radius | Shared candidate filtering respects those fields and searches beyond the previous first-15-store cutoff | Catalog, SOS and cart eligibility regressions |
| SOS displayed global stock as nearby stock and supported only one unit per selection | Same delivery-area summary as catalog/detail; keyboard selection, quantity controls, subtotal and clear error state | Real browser guest cart and checkout flow at mobile/desktop widths |
| Retried checkout could not recover a successful order after a lost response | Customer-scoped idempotency identity, request hash, transactional retry and stable frontend retry key | Parallel retry test and browser test dropping the first committed response |
| A withdrawn catalog item could proceed from an older cart | Active/canonical catalog validation repeated in routing and order creation | Checkout refuses the withdrawn item without consuming stock |
| Pharmacy timeout function existed without a usable worker | Persisted-event timeout worker with per-order transactional recheck, fallback, stock restoration and notifications | Concurrent timeout workers release stock once; replacement receives its own batch snapshot |
| Invoice OCR ignored the upload and returned random sample invoice products | Explicit unavailable response; import confirmation blocked; UI identifies unavailable integration | Regression confirms arbitrary input produces no extraction or inventory |
| Ambulance request claimed dispatch without any provider; frontend also claimed success on errors | Honest unavailable API and contact page with a real `tel:112` link and optional local coordinates | API and browser checks; no dispatch or emergency details logged |
| Billing configuration claimed a live connection without receiving a provider event | CONFIGURED state until a signed webhook succeeds; status-refresh button accurately labeled | Existing signed-webhook tests preserved |
| Startup could silently fall back to a populated demonstration database | In-memory fallback and demo seed require explicit flags; automatic seeding restricted to local database hosts | Code review; default settings documented and disabled |
| Known production dependency advisories | Updated MongoDB/Mongoose, Multer, Socket.IO, SheetJS, Axios/router and affected dependencies; adapted model middleware | Production audits report zero known advisories; integration/browser/build checks pass |

The previous “Selected quantity unavailable” message is retained only for a genuine failed quantity check. Catalog, item quote and checkout use eligible pharmacy inventory. Quantities from different pharmacies are never added together to claim a single pharmacy can fulfil an order. Missing inventory is still `UNKNOWN`; API errors remain errors. No availability is hardcoded.

## Phases 2–4 — Core commerce, pharmacy fulfilment and SOS

Reused the catalog/search endpoints, tri-state stock utilities, backend pharmacy-scoring engine, cart pricing, prescription gates, transaction wrapper, order state machine, pharmacy dashboard and SOS design. Checkout continues to choose the pharmacy on the backend and accepts COD only. It revalidates actual stock and the confirmed total. Multi-pharmacy checkout remains disabled because child-order fulfilment is not implemented.

`stockQuantity` represents units available to sell. Checkout deducts them transactionally as an allocation; cancellation/reassignment restores them through the existing lifecycle. A second reserved counter was not added, which would risk double deductions for existing orders. Batch and expiry snapshots follow the newly assigned pharmacy. A fallback preserves the customer's agreed total; pharmacy settlement of any cost difference needs an explicit operational policy before launch.

The timeout endpoint is `POST /api/maintenance/order-timeouts`. It requires `Authorization: Bearer <CRON_SECRET>` with a configured secret of at least 32 characters. It processes at most 25 pending COD orders per invocation; active review/confirmation times are rechecked inside transactions. `PHARMACY_CONFIRMATION_TIMEOUT_MINUTES` defaults to 10. Configure an external scheduler to invoke it every minute. **No production scheduler or new secret was provisioned in this change.** Existing non-COD/paid orders are excluded to avoid unimplemented refunds.

New stock without an expiry date is retained for pharmacy correction but cannot be sold. Existing records were not backfilled or reset. The current inventory schema still supports one record per pharmacy/medicine; multi-batch FEFO allocation and recalls require a separate migration and operational design.

## Phase 5 — Supporting healthcare modules and readiness

Preserved existing reminders, cycle tracking, consultations, labs, health records, prescription uploads and informational assistant. Added bounded AI message validation, active-catalog-only context, stricter informational instructions and sanitized provider-error logging. No private health-record retrieval was added to the AI integration.

| Feature | Actual readiness / limitation |
| --- | --- |
| Password recovery | Resend implementation exists; requires verified sender and deployment settings; real email delivery not tested |
| Payments | COD functional in isolated tests; online capture/refunds remain unavailable |
| Prescription files | Existing private MongoDB file storage and access checks retained; malware scanning, retention/deletion and legacy migration still needed |
| AI | Honest unavailable fallback; optional Gemini SDK/configuration not present in the normal install; OpenAI integration and clinical response evaluation remain incomplete |
| Ambulance dispatch | Not integrated; page is a contact workflow and never confirms dispatch |
| Invoice OCR | Not integrated; CSV/manual inventory remain available |
| Billing ERP | Signed webhook ingestion exists; actual provider configuration and reconciliation must be verified |
| Consultations/labs | Existing internal booking workflows preserved; external provider/video/report fulfilment not verified |
| Family/pet care and multilingual UI | Future product phases; no fabricated integrations or language coverage claimed |

## Phase 6 — Verification and remaining risks

Baseline: 139 tests passed in 14 suites. Final: 162 tests passed in 15 suites, including 23 new core reliability cases. Full results are recorded in `QUICKMEDS_TEST_RESULTS_2026-12-13.md`. Vite production build and `git diff --check` pass. The browser harness uses a fresh local replica set and real app endpoints, with outbound browser requests blocked. It verifies SOS at 320/390/1440 pixels, keyboard selection, quantities, guest merge, login, confirmed checkout, lost-response retry, stock decrement, customer routes, pharmacy routes and unavailable service states. No browser exceptions occurred.

Both production dependency audits report zero known vulnerabilities. The full server audit still reports 20 moderate development-tool advisories through Jest/glob and nodemon/minimatch; these require a separate test-toolchain migration. No lint task is configured, so linting was not executed. Jest still requires force exit for existing open handles. A local browser run is not proof of real-world delivery performance, clinical safety or production availability.

Further launch priorities: restore/verify live database access and read-only integrity checks; enable and monitor the timeout scheduler; confirm verified pharmacy records and real batch expiry; verify email, prescriptions and service-provider operations; complete pharmacy reconciliation, durable notification outbox and distributed rate limiting; then add supporting modules by readiness. Public Vercel routing and production API access must be checked separately after deployment.

## Run and reproduce

Use Node 22.12+ or 24 and a MongoDB replica set. Copy `.env.example` to `server/.env` with local settings; leave demo flags false for real deployments.

```sh
npm install
npm --prefix server ci
npm --prefix client ci
npm run dev
npm --prefix client run build
node server/scripts/runLocalTests.cjs
```

The test harness uses the cached local `mongod` binary on this machine. Elsewhere set `MONGOD_BINARY` to your MongoDB executable, or set `QUICKMEDS_TEST_MONGODB_URI` to a disposable replica-set database and run `npm test --prefix server`. Test commands create fixtures and must never point at production.

For browser checks, install/provide `playwright-core`, set `PLAYWRIGHT_MODULE` to its module path and optionally `CHROME_PATH` to Chromium, then run `node server/scripts/verifyStorefront.cjs`. The harness creates its own database and prints its screenshot directory.

## Main files changed

- Inventory: `inventoryController.js`, `inventorySyncService.js`, `PharmacyInventory.js`, `inventoryRoutes.js`, and inventory tests.
- Routing/orders: `smartRoutingService.js`, `medicineController.js`, `cartQuote.js`, `orderController.js`, `orderService.js`, `Order.js`, `transactional.js`, `checkoutIdentity.js`, `orderTimeoutService.js`, `maintenanceRoutes.js`, `Checkout.jsx`.
- User experience: `EmergencyEssentialsSection.jsx`, `sos.css`, `AmbulanceAssistance.jsx`, `PharmacyInventory.jsx`, `ToastContext.jsx`, `api.js`.
- Security/runtime: dependency manifests/lockfiles, Mongoose model hooks, `db.js`, `errorHandler.js`, AI validation/service, `.env.example`.
- Verification: `coreReliability.test.js`, existing fixture updates, `runLocalTests.cjs`, `verifyStorefront.cjs`, this audit and test report.

Existing unrelated deleted medicine-image files and untracked legacy audit files were excluded from this work.

## References checked

- [India Ministry of Home Affairs: official 112 emergency service](https://www.mha.gov.in/emergency-response-support-system-erss)
- [Mongoose 9 migration and middleware changes](https://mongoosejs.com/docs/migrating_to_9.html)
- [MongoDB driver's Jest runtime-adapter issue and documented workaround](https://jira.mongodb.org/browse/NODE-7832)
- [Official SheetJS installation source](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/)
