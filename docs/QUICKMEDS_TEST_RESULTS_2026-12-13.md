# QuickMeds test results — 13 December 2026

Executed against a disposable local MongoDB replica set. 162 passed, 0 failed, 0 skipped; 15 suites passed.

## Additional checks

| Check | Result |
| --- | --- |
| Vite production build | PASS |
| Browser: SOS at 320, 390 and 1440 pixels, keyboard selection and quantity controls | PASS |
| Browser: guest cart, sign-in, checkout, automatic pharmacy assignment | PASS |
| Browser: lost checkout response and retry produces one order and one stock deduction | PASS |
| Browser: zero/missing stock, customer routes, pharmacy routes, honest ambulance/OCR state | PASS |
| Production dependency audit: server and client | PASS — zero known advisories |
| Full server dependency audit including development tools | 20 moderate advisories remain in test/dev tools |
| Lint | NOT EXECUTED — no configured lint command |
| Live database integrity | NOT EXECUTED — configured connection refused |
| External payment, email delivery, ambulance, OCR, AI-provider fulfilment | NOT EXECUTED — production integrations not configured/verified |
| Production scheduler | NOT EXECUTED — timeout worker implemented and tested locally; scheduling not configured |

## coreReliability.test.js

| Test | Result |
| --- | --- |
| Core e-pharmacy reliability regressions changes price without increasing stock and records a zero quantity delta | PASSED |
| Core e-pharmacy reliability regressions keeps expired inventory unavailable when only its price changes | PASSED |
| Core e-pharmacy reliability regressions honours a pharmacy disabling an inventory item | PASSED |
| Core e-pharmacy reliability regressions rejects malformed stock quantity 1.5 without changing inventory | PASSED |
| Core e-pharmacy reliability regressions rejects malformed stock quantity -1 without changing inventory | PASSED |
| Core e-pharmacy reliability regressions rejects malformed stock quantity true without changing inventory | PASSED |
| Core e-pharmacy reliability regressions rejects malformed stock quantity [] without changing inventory | PASSED |
| Core e-pharmacy reliability regressions rejects malformed stock quantity "" without changing inventory | PASSED |
| Core e-pharmacy reliability regressions rolls back the entire import when a row has an invalid quantity | PASSED |
| Core e-pharmacy reliability regressions preserves concurrent inventory additions | PASSED |
| Core e-pharmacy reliability regressions does not invent an expiry date for newly imported stock | PASSED |
| Core e-pharmacy reliability regressions excludes an ineligible pharmacy from catalog, SOS and cart: {"deliveryAvailable":false} | PASSED |
| Core e-pharmacy reliability regressions excludes an ineligible pharmacy from catalog, SOS and cart: {"operatingHours.isOpenToday":false} | PASSED |
| Core e-pharmacy reliability regressions excludes an ineligible pharmacy from catalog, SOS and cart: {"serviceRadiusKm":0.1,"location.coordinates":[77.21,28.6]} | PASSED |
| Core e-pharmacy reliability regressions rejects a medicine withdrawn after it was added to the cart | PASSED |
| Core e-pharmacy reliability regressions returns the original order for repeated and concurrent checkout requests | PASSED |
| Core e-pharmacy reliability regressions never oversells the last unit across two customers | PASSED |
| Core e-pharmacy reliability regressions does not claim an ambulance was dispatched without an integration | PASSED |
| Core e-pharmacy reliability regressions does not generate inventory from an unrelated invoice image | PASSED |
| Core e-pharmacy reliability regressions denies customer and unauthenticated inventory writes | PASSED |
| Core e-pharmacy reliability regressions preserves zero quantities and leaves missing expiry unconfirmed in CSV previews | PASSED |
| Core e-pharmacy reliability regressions releases a timed-out order exactly once when no replacement exists | PASSED |
| Core e-pharmacy reliability regressions automatically reassigns a timed-out order with the new batch snapshot | PASSED |

## cartAvailability.test.js

| Test | Result |
| --- | --- |
| Purchasable medicine inventory checks address and quantity against the same delivery candidates used to quote an item | PASSED |
| Purchasable medicine inventory restricts stock diagnostics to admins and distinguishes missing, broken and stale records | PASSED |
| Purchasable medicine inventory selects eligible offers by price and by the full resulting cart quantity | PASSED |
| Purchasable medicine inventory assigns the nearby pharmacy even if the customer supplies a cheaper distant store | PASSED |
| Purchasable medicine inventory shows stocked matches before newer unconfirmed matches across pages | PASSED |
| Purchasable medicine inventory rejects invalid quantity 0 | PASSED |
| Purchasable medicine inventory rejects invalid quantity -1 | PASSED |
| Purchasable medicine inventory rejects invalid quantity 1.5 | PASSED |
| Purchasable medicine inventory rejects invalid quantity "many" | PASSED |
| Purchasable medicine inventory rejects invalid quantity [1] | PASSED |
| Purchasable medicine inventory rejects invalid quantity 101 | PASSED |
| Purchasable medicine inventory distinguishes confirmed zero, incomplete balances and missing mappings | PASSED |

## rejectionFallback.test.js

| Test | Result |
| --- | --- |
| Pharmacy Rejection → Automatic Fallback Routing T1: Pharmacy rejection triggers fallback, order does not become REJECTED | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T2: Fallback selects a different pharmacy than the rejected one | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T3: Rejected pharmacy is recorded in previousPharmacyIds | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T4: Multiple consecutive rejections trigger multiple fallbacks | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T5: After fallback, order is assigned to an eligible pharmacy | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T7: Old pharmacy inventory is restored after fallback | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T8: New pharmacy inventory is decremented after fallback | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T13: Order ID and _id remain unchanged after fallback | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T14: Prescription status preserved across fallback | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T15: Concurrent fallback attempts are blocked by fallbackLock | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T16: Previously attempted pharmacies are never re-selected | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing T12: Status history records both rejection event and fallback reassignment | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing State machine allows FULFILMENT_UNAVAILABLE from PLACED and PHARMACY_REVIEW | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing FULFILMENT_UNAVAILABLE is a terminal state | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing Customer cancellation (CANCELLED) still works from PLACED | PASSED |
| Pharmacy Rejection → Automatic Fallback Routing Timeout fallback still works alongside rejection fallback | PASSED |

## fallbackConcurrency.test.js

| Test | Result |
| --- | --- |
| Adversarial Fallback Routing & Concurrency Verification 1. Repeated Fallback Triggers & Exhaustion Handling 1.1 Sequential fallbacks cycle through candidate pharmacies in optimal order (P0 -> P1 -> P2 -> P3) | PASSED |
| Adversarial Fallback Routing & Concurrency Verification 1. Repeated Fallback Triggers & Exhaustion Handling 1.2 Exhaustion handling: Throws 400 Bad Request when all candidate pharmacies are exhausted | PASSED |
| Adversarial Fallback Routing & Concurrency Verification 2. Circular Reassignment Prevention (previousPharmacyIds) 2.1 Never reassigns back to previously attempted pharmacies even if they are closer or higher rated | PASSED |
| Adversarial Fallback Routing & Concurrency Verification 3. Atomic Inventory Conservation 3.1 Stock conservation invariant holds across all fallbacks (Sum of Stock + Reserved == Total Stock) | PASSED |
| Adversarial Fallback Routing & Concurrency Verification 3. Atomic Inventory Conservation 3.2 Insufficient stock at fallback candidate prevents inventory corruption and preserves stock | PASSED |
| Adversarial Fallback Routing & Concurrency Verification 4. Adversarial Concurrency & Race Conditions 4.1 Concurrent fallback triggers on the same order: stress-test parallel execution and detect race conditions | PASSED |
| Adversarial Fallback Routing & Concurrency Verification 4. Adversarial Concurrency & Race Conditions 4.2 Rejects fallback trigger when order is already in non-fallbackable state (e.g. ACCEPTED or DELIVERED) | PASSED |
| Adversarial Fallback Routing & Concurrency Verification 4. Adversarial Concurrency & Race Conditions 4.3 Rejects fallback trigger on non-existent order ID with 404 | PASSED |

## discountSystem.test.js

| Test | Result |
| --- | --- |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations calculatePromotionalPrice should calculate accurate percentage discount | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations calculatePromotionalPrice should respect maxDiscountAmount cap on percentage discounts | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations calculatePromotionalPrice should calculate accurate fixed amount discount | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations calculatePromotionalPrice should apply the 50% policy cap to fixed discounts | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations calculatePromotionalPrice should return null for invalid or zero MRP | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations calculatePromotionalPrice should return null when promotion is null or undefined | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations resolveEffectivePrice should pick pharmacy price when pharmacy price is cheaper than promotion | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations resolveEffectivePrice should pick promotional price when promotion offers a better deal than pharmacy price | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations resolveEffectivePrice should use pharmacy price or MRP when no promotion exists | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations resolveEffectivePrice should fallback cleanly to MRP when pharmacy price is missing and no promotion | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations findPromotionInMap should prioritize the higher priority applicable promotion | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations findPromotionInMap should fallback to category promotion when no direct match exists | PASSED |
| Production Discount & Promotion System Test Suite Unit Tests: discountService calculations findPromotionInMap should return null when neither medicine ID nor category matches | PASSED |
| Production Discount & Promotion System Test Suite Promotion Admin API Endpoints should reject unauthorized request without token with 401 | PASSED |
| Production Discount & Promotion System Test Suite Promotion Admin API Endpoints should reject non-admin users with 403 Forbidden | PASSED |
| Production Discount & Promotion System Test Suite Promotion Admin API Endpoints should reject promotion with discount percentage > 50% for compliance | PASSED |
| Production Discount & Promotion System Test Suite Promotion Admin API Endpoints should reject promotion with end date before start date | PASSED |
| Production Discount & Promotion System Test Suite Promotion Admin API Endpoints should create a valid modest promotion (15% off) successfully | PASSED |
| Production Discount & Promotion System Test Suite Promotion Admin API Endpoints should NOT apply an expired promotion | PASSED |
| Production Discount & Promotion System Test Suite Promotion Admin API Endpoints should securely apply promotional price in cart and ignore client price manipulation | PASSED |

## adversarialRouting.test.js

| Test | Result |
| --- | --- |
| Adversarial & Boundary Verification for Smart Routing Service 1. Boundary Conditions & Stock Extremes 1.1 Zero available stock across all items returns 0 availability score and composite <= 0.65 | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 1. Boundary Conditions & Stock Extremes 1.2 Requested quantity far exceeding stock (> 1000 units) flags item as missing | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 1. Boundary Conditions & Stock Extremes 1.3 Boundary distance: Exactly at max radius (15.0 km) yields proximity score 0.0 | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 1. Boundary Conditions & Stock Extremes 1.4 Distance far beyond max radius (> 15 km, e.g. 50 km, 500 km) clamps proximity & ETA scores to 0 without negative values | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 1. Boundary Conditions & Stock Extremes 1.5 Distance of 0.0 km (co-located) yields proximity 1.0 and ETA minimum buffer of 12 minutes | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 1. Boundary Conditions & Stock Extremes 1.6 Negative distance input is safely clamped without crashing or producing scores > 1.0 | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 2. Mathematical Stability & Zero-Division Protections 2.1 Price normalization: minBasketPrice === maxBasketPrice avoids division by zero and gives priceScore = 1.0 | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 2. Mathematical Stability & Zero-Division Protections 2.2 Price normalization: 0 min and 0 max price does not produce NaN or Infinity | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 2. Mathematical Stability & Zero-Division Protections 2.3 Availability normalization: totalItemsCount = 0 avoids division by zero and yields 0.0 | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 2. Mathematical Stability & Zero-Division Protections 2.4 Distance normalization: maxDistanceKm = 0 or negative falls back to DEFAULT_MAX_DISTANCE_KM (15) | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 2. Mathematical Stability & Zero-Division Protections 2.5 Rating normalization: undefined, 0, negative, or > 5.0 rating values are safely handled | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 2. Mathematical Stability & Zero-Division Protections 2.6 Floating point precision: breakdown values and compositeScore are rounded to 4 decimals | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 3. Split-Basket Set Cover & Candidate Tie-Breaking 3.1 Disjoint inventories: Correctly selects optimal pair covering 100% of cart | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 3. Split-Basket Set Cover & Candidate Tie-Breaking 3.2 Equal coverage tie-breaking: Selects pair with higher average composite score | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 3. Split-Basket Set Cover & Candidate Tie-Breaking 3.3 Fewer than 2 candidates returns null without throwing | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 3. Split-Basket Set Cover & Candidate Tie-Breaking 3.4 Identical candidate scores sort stably and generate valid alternative plan | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 4. Geographic Calculations & Extreme Coordinate Points 4.1 Identical coordinates return 0.0 km distance | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 4. Geographic Calculations & Extreme Coordinate Points 4.2 Missing coordinates return 0 distance without throw | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 4. Geographic Calculations & Extreme Coordinate Points 4.3 Global extreme coordinates (Poles & Equator) calculate valid spherical distances | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 4. Geographic Calculations & Extreme Coordinate Points 4.4 Delivery fee calculation tiers and ₹120 ceiling | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 5. Fuzzing & Invariant Stress Harness (1,000 Random Inputs) 5.1 Maintains 0.0 <= score <= 1.0 and isFinite across 1,000 randomized candidate evaluations | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 5. Fuzzing & Invariant Stress Harness (1,000 Random Inputs) 5.2 Stress-test findSplitBasketOption bounds and detect whether jointCoverage exceeds 1.0 | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 6. optimizeFulfilmentPlan End-to-End Flow & Fallbacks 6.1 Returns zero stock fallback when pharmacies exist but have 0 inventory | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 6. optimizeFulfilmentPlan End-to-End Flow & Fallbacks 6.2 Handles split-basket fulfilment when 2 stores complement each other | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 6. optimizeFulfilmentPlan End-to-End Flow & Fallbacks 6.3 Respects excludePharmacyIds and does not route to excluded stores | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 6. optimizeFulfilmentPlan End-to-End Flow & Fallbacks 6.4 Handles non-array coordinates objects ({ lat, lng } and { latitude, longitude }) gracefully | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 6. optimizeFulfilmentPlan End-to-End Flow & Fallbacks 6.5 Handles malformed cart item with missing/null medicineId gracefully without throwing TypeError | PASSED |
| Adversarial & Boundary Verification for Smart Routing Service 6. optimizeFulfilmentPlan End-to-End Flow & Fallbacks 6.6 Negative item quantity boundary condition is normalized to prevent zero-stock bypass | PASSED |

## auth.test.js

| Test | Result |
| --- | --- |
| Authentication API Endpoint Tests should validate missing registration fields with 400 | PASSED |
| Authentication API Endpoint Tests should validate invalid email formats with 400 | PASSED |
| Authentication API Endpoint Tests should reject missing login password with 400 | PASSED |

## e2eOrderRiderTracking.test.js

| Test | Result |
| --- | --- |
| End-to-End Order -> Pharmacy -> Rider -> Customer Pipeline Integration Tests Step 1: Order creation establishes PLACED state in database | PASSED |
| End-to-End Order -> Pharmacy -> Rider -> Customer Pipeline Integration Tests Step 2: Pharmacy transitions through ACCEPTED -> PREPARING -> READY_FOR_PICKUP | PASSED |
| End-to-End Order -> Pharmacy -> Rider -> Customer Pipeline Integration Tests Step 3: autoAssignDeliveryPartner assigns available rider and sets status to DELIVERY_ASSIGNED | PASSED |
| End-to-End Order -> Pharmacy -> Rider -> Customer Pipeline Integration Tests Step 4: Atomic concurrency - second order claims second available rider without conflict | PASSED |
| End-to-End Order -> Pharmacy -> Rider -> Customer Pipeline Integration Tests Step 5: Full Rider delivery lifecycle through ARRIVED_AT_PHARMACY -> OUT_FOR_DELIVERY -> ARRIVED_NEAR_CUSTOMER -> DELIVERED | PASSED |
| End-to-End Order -> Pharmacy -> Rider -> Customer Pipeline Integration Tests Step 6: reconcileDeliveryPartners self-heals rider after delivery completion | PASSED |

## addressCoordinates.test.js

| Test | Result |
| --- | --- |
| Saved delivery locations saves postal information without inventing a location | PASSED |
| Saved delivery locations requires confirmation of legacy default coordinates and retains an explicitly confirmed point | PASSED |

## routing.test.js

| Test | Result |
| --- | --- |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 1: Single-Item Match with 100% Stock at Nearest Pharmacy should compute high composite score for nearest pharmacy with 100% availability | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 2: Multi-Item Whole Basket Match at Single Store should favor full coverage pharmacy over closer pharmacy with partial coverage | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 3: Split-Basket Scenario when Multiple Stores are Needed should generate valid split-basket explanation and combined coverage | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 3: Split-Basket Scenario when Multiple Stores are Needed should correctly determine optimal split basket pair using findSplitBasketOption | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 4: Zero Stock / No Coverage Fallback should assign zero availability score when zero items are in stock | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 4: Zero Stock / No Coverage Fallback should handle single-store explanation generation correctly | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 4: Zero Stock / No Coverage Fallback should return zero coverage plan structure when cart is empty in optimizeFulfilmentPlan | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 5: Multi-Factor Scoring Weight Validation should strictly adhere to defined scoring weights summing to 1.00 | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 6: ETA & Distance Helper Logic should compute minimum 12 minute ETA buffer and scale with distance | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 7: Basket Price Calculation Helper should compute accurate subtotal across requested items and quantities | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 8: Order State Machine & Fallback Rules should validate legitimate order state transitions | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 8: Order State Machine & Fallback Rules should reject illegal state transitions with ApiError | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 9: HTTP REST API Endpoints POST /api/routing/optimize should reject empty items with 400 | PASSED |
| Smart Fulfilment Routing Engine (Milestone 1 Test Suite) Scenario 9: HTTP REST API Endpoints GET /api/routing/pharmacies-map should return pharmacy network map data | PASSED |

## inventorySync.test.js

| Test | Result |
| --- | --- |
| Pharmacy Inventory Ecosystem & Sync Service Tests 1. Fuzzy Similarity & Catalog Matching calculateSimilarity returns high score for identical strings | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 1. Fuzzy Similarity & Catalog Matching calculateSimilarity returns good score for slight variations | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 1. Fuzzy Similarity & Catalog Matching matchWithMasterCatalog matches exact and fuzzy medicine names | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 2. Single Item Synchronization & Activity Audit syncSingleItem successfully adds medicine and creates InventoryActivity | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 2. Single Item Synchronization & Activity Audit syncSingleItem DEDUCT correctly decrements stock | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 3. Bulk Spreadsheet Parser & Import parseAndMatchSpreadsheet parses buffer and matches columns | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 3. Bulk Spreadsheet Parser & Import bulkSyncInventory updates stock for multiple medicines | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 4. Purchase Invoice OCR Extraction parseInvoiceOCR reports the missing integration without fabricating items | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 5. Billing Webhook & Idempotency processBillingWebhook updates stock and enforces idempotency | PASSED |
| Pharmacy Inventory Ecosystem & Sync Service Tests 6. Demo POS Sale Simulator simulateBillingSale decrements stock and logs BILLING_SALE activity | PASSED |

## deliveryWorkflow.test.js

| Test | Result |
| --- | --- |
| Three-Sided Delivery Tracking & State Machine Tests 1. State Machine Guard Validations allows valid 10-state linear progression | PASSED |
| Three-Sided Delivery Tracking & State Machine Tests 1. State Machine Guard Validations rejects invalid backwards or contradictory transitions | PASSED |
| Three-Sided Delivery Tracking & State Machine Tests 2. End-to-End Order Delivery Lifecycle Execution creates order in PLACED state and assigns to pharmacy | PASSED |
| Three-Sided Delivery Tracking & State Machine Tests 2. End-to-End Order Delivery Lifecycle Execution pharmacy accepts order and transitions to ACCEPTED ➔ PREPARING ➔ READY_FOR_PICKUP | PASSED |
| Three-Sided Delivery Tracking & State Machine Tests 2. End-to-End Order Delivery Lifecycle Execution autoAssignDeliveryPartner assigns available rider to order | PASSED |
| Three-Sided Delivery Tracking & State Machine Tests 2. End-to-End Order Delivery Lifecycle Execution rider progresses through ARRIVED_AT_PHARMACY ➔ OUT_FOR_DELIVERY ➔ ARRIVED_NEAR_CUSTOMER ➔ DELIVERED | PASSED |
| Three-Sided Delivery Tracking & State Machine Tests 3. Fallback Rerouting and Rider Reset Safety creates order with rider and confirms baseline | PASSED |

## research.test.js

| Test | Result |
| --- | --- |
| Research Survey Controller Unit Tests should return default research survey benchmarks with valid fields | PASSED |
| Research Survey Controller Unit Tests should update research survey metrics when valid payload is passed | PASSED |

## prescriptionAuthenticity.test.js

| Test | Result |
| --- | --- |
| Prescription AI-Generated Image Authenticity Screening Service 1. Accurately flags document with synthetic generative AI prompt metadata as HIGH RISK | PASSED |
| Prescription AI-Generated Image Authenticity Screening Service 2. Accurately evaluates smartphone camera capture with authentic EXIF as LOW RISK | PASSED |
| Prescription AI-Generated Image Authenticity Screening Service 3. Categorizes re-compressed / metadata-stripped document as MEDIUM RISK for clinical attention | PASSED |
| Prescription AI-Generated Image Authenticity Screening Service 4. Includes standard clinical disclaimer affirming pharmacist final authority | PASSED |

## utils.test.js

| Test | Result |
| --- | --- |
| Utility Function Unit Tests Geo & Distance Utils should calculate accurate Haversine distance between two coordinates | PASSED |
| Utility Function Unit Tests Geo & Distance Utils should calculate zero distance for identical coordinates | PASSED |
| Utility Function Unit Tests Geo & Distance Utils should compute base delivery fee for nearby distances | PASSED |
| Utility Function Unit Tests Geo & Distance Utils should compute tiered delivery fee for distances > 3km | PASSED |
| Utility Function Unit Tests Geo & Distance Utils should estimate delivery time in minutes | PASSED |
| Utility Function Unit Tests Order ID Generator should generate formatted Medirush Order ID | PASSED |
| Utility Function Unit Tests ApiError Class should correctly instantiate ApiError with status and message | PASSED |
