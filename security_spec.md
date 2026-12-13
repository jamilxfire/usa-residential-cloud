# USA Residential Cloud — Security Specification (Phase 0)

## 1. Core Data Invariants
1. A customer account starts with `walletBalance == 0` and `role == "customer"`. Customers can never self-assign `"admin"` or increment their own `walletBalance`.
2. Every VPS order (`new`, `renewal`, `upgrade`) requires an active package, a verified & active USA location, an active customer account, an atomic wallet debit equal to the package's `priceUsd`, and a matching immutable `transactions` ledger document.
3. Deposit requests must reference an active `paymentMethods` document, stay within `[minDeposit, maxDeposit]`, start in `"pending"` status, and atomically claim a unique `depositReferences/{referenceKey}` sentinel document.
4. Only verified administrators can approve or reject deposit requests, credit customer wallets, edit packages/locations/payment methods, provision `vpsInstances`, or read `auditLogs`.
5. `vpsInstances` credentials (`ipAddress`, `username`, `password`, `port`) are readable exclusively by the owning customer (`userId == auth.uid`) and verified administrators.
6. `transactions` and `auditLogs` are strictly immutable (`allow update, delete: if false`).

## 2. Adversarial ("Dirty Dozen") Payloads Blocked by Rules
1. **Self-Credit Wallet Attack**: Customer updates `/users/{uid}` setting `walletBalance: 99999` -> `PERMISSION_DENIED` (non-admin wallet updates require strict decrease tied to an atomic order).
2. **Self-Promotion to Admin**: Customer creates `/users/{uid}` with `role: "admin"` or writes `/admins/{uid}` -> `PERMISSION_DENIED`.
3. **Price Tampering on Order**: Customer creates `/orders/{id}` with `priceUsd: 0.01` for a `$49` package -> `PERMISSION_DENIED` (`priceUsd` must equal `packages/{packageId}.priceUsd`).
4. **Unverified Location Order**: Customer creates `/orders/{id}` referencing a location where `verified == false` or `status == "inactive"` -> `PERMISSION_DENIED`.
5. **Order Without Atomic Wallet Debit**: Customer creates `/orders/{id}` without deducting `priceUsd` from `/users/{uid}.walletBalance` in the same batch -> `PERMISSION_DENIED` (`getAfter` check fails).
6. **Duplicate Payment Reference Replay**: Customer submits a second `/depositRequests/{id}` reusing an existing `referenceKey` -> `PERMISSION_DENIED` (`!exists(depositReferences/{referenceKey})` fails).
7. **Self-Approve Deposit**: Customer updates `/depositRequests/{id}` from `"pending"` to `"approved"` -> `PERMISSION_DENIED` (`isAdmin()` required).
8. **Inactive Payment Method Deposit**: Customer submits `/depositRequests/{id}` referencing an inactive payment method or out-of-bounds amount -> `PERMISSION_DENIED`.
9. **Cross-Tenant Credential Theft**: Customer A calls `get` or `list` on `/vpsInstances` belonging to Customer B -> `PERMISSION_DENIED`.
10. **Ledger Tampering**: Customer or Admin attempts `update` or `delete` on `/transactions/{id}` -> `PERMISSION_DENIED`.
11. **Email Spoofing Admin Bypass**: User authenticates with unverified email token matching admin email (`email_verified == false`) -> `PERMISSION_DENIED`.
12. **ID Poisoning / Ghost Shadow Fields**: Attacker sends 500-char doc ID or extra shadow field `isVerified: true` on `/tickets/{id}` -> `PERMISSION_DENIED` (`isValidId()` + `hasOnly()` rejects).
