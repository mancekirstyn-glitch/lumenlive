# Lumen Live PayID Transfer Security Design

## Scope

This design covers manual PayID transfer requests, evidence submission, administrator review, wallet crediting, auditability, and operational controls. It assumes PayID remains a manual bank-transfer workflow; no payment-provider webhook is treated as authoritative.

## Security principles

1. The browser can create a request, but only the server can determine pack price, token quantity, status transitions, and wallet credits.
2. A transfer request is never proof of payment. Tokens are credited only after an authorized admin approves it.
3. Every approval, rejection, expiry, and administrative change is immutable and auditable.
4. Wallet credits are ledger entries with a unique business reference. Replaying an approval can never create a second credit.
5. Store the minimum payment information needed for reconciliation. Never store banking passwords, full card numbers, security codes, or unredacted bank statements.

## Core tables

### `payid_orders`

| Column | Purpose |
|---|---|
| `id` BIGINT PK | Internal identifier |
| `public_id` CHAR(26) UNIQUE | Non-sequential identifier exposed to clients |
| `user_id` BIGINT NOT NULL | Request owner |
| `pack_id` VARCHAR(32) NOT NULL | Catalog identifier |
| `token_amount` INT UNSIGNED NOT NULL | Immutable snapshot of tokens purchased |
| `amount_minor` INT UNSIGNED NOT NULL | Immutable snapshot of AUD cents |
| `currency` CHAR(3) NOT NULL DEFAULT `AUD` | Currency snapshot |
| `reference_id` VARCHAR(32) UNIQUE NOT NULL | User-entered transfer reference, e.g. `LUMEN-...` |
| `recipient_config_version` VARCHAR(64) NULL | Configuration version/hash, not the secret recipient value |
| `status` ENUM(`pending`,`under_review`,`approved`,`rejected`,`expired`,`cancelled`) | State machine |
| `expires_at` TIMESTAMP NOT NULL | Prevents indefinite pending orders |
| `created_at`, `updated_at` | Timestamps |
| `version` INT NOT NULL DEFAULT 0 | Optimistic concurrency guard |

Recommended indexes: `(status, created_at)`, `(user_id, created_at)`, `(expires_at, status)`.

Do not allow clients to submit `token_amount`, `amount_minor`, `currency`, `reference_id`, or `recipient_config_version`. The server resolves those values from the selected pack and current configuration.

### `payid_submissions`

A separate table allows a user to submit transfer details without mutating the original order snapshot.

| Column | Purpose |
|---|---|
| `id` BIGINT PK | Submission identifier |
| `order_id` BIGINT NOT NULL | Parent order |
| `claimed_amount_minor` INT UNSIGNED NOT NULL | Amount the user says they transferred |
| `transferred_at` TIMESTAMP NULL | Claimed transfer time |
| `sender_name` VARCHAR(160) NULL | Optional reconciliation hint; minimize retention |
| `bank_reference_redacted` VARCHAR(32) NULL | Optional redacted bank reference only |
| `proof_object_key` VARCHAR(512) NULL | Private object-storage key; never a public URL |
| `submitted_by_user_id` BIGINT NOT NULL | Must equal order owner for normal flow |
| `created_at` TIMESTAMP NOT NULL | Submission time |

Validate that the claimed amount matches the order amount before allowing review, but do not auto-approve based only on matching data.

### `payid_review_actions`

Append-only audit record for every review decision and administrative action.

| Column | Purpose |
|---|---|
| `id` BIGINT PK | Audit identifier |
| `order_id` BIGINT NOT NULL | Parent order |
| `actor_user_id` BIGINT NOT NULL | Admin who acted |
| `action` ENUM(`submitted`,`marked_under_review`,`approved`,`rejected`,`expired`,`cancelled`,`note_added`) | Action type |
| `reason_code` VARCHAR(64) NULL | Controlled reason, such as `amount_mismatch` |
| `note` TEXT NULL | Human explanation; reject sensitive data |
| `before_status`, `after_status` | State transition evidence |
| `request_id` CHAR(36) NULL | Correlates retries and support investigations |
| `ip_hash` BINARY(32) NULL | Optional short-retention forensic signal |
| `created_at` TIMESTAMP NOT NULL | Immutable event time |

Never update or delete these rows from the application. Restrict direct database access to a break-glass role.

### `wallet_transactions`

Keep the current wallet ledger, but enforce a unique credit reference such as `payid:<order_public_id>`. For a credit, store `source_type = payid_order` and `source_id = order_id` in addition to the human-readable reason. A reversal must be a new debit/adjustment entry; never edit an approved credit in place.

### Optional `admin_roles`

If the application will have more than one administrator, use a dedicated role table rather than treating every `users.role = admin` account as equivalent.

| Column | Purpose |
|---|---|
| `user_id` | Admin identity |
| `role` ENUM(`payid_reviewer`,`payid_supervisor`,`support`,`owner`) | Least-privilege role |
| `granted_by`, `granted_at`, `revoked_at` | Role audit |

Require `payid_supervisor` approval for large-value orders or second-review policies.

## State machine

Allowed transitions:

- `pending -> under_review`
- `pending -> expired`
- `under_review -> approved`
- `under_review -> rejected`
- `under_review -> pending` only for an explicit return-for-more-information action
- `approved` and `rejected` are terminal for the order
- Corrections after approval use a separate wallet adjustment workflow and never reopen the order

Use a single server-side transition function. Every transition must validate the current state, insert a review action, and update the order in one transaction.

## Approval transaction

For an approval request:

1. Authenticate the admin and authorize the required PayID reviewer role.
2. Validate the order ID, decision, and optional reason against a strict schema.
3. Start a database transaction.
4. Lock the order row with `SELECT ... FOR UPDATE`.
5. If the order is already terminal, return its existing outcome without creating a credit.
6. Confirm the order is `under_review` or `pending`, is not expired, and has a valid submission.
7. Lock or create the user wallet row.
8. Insert the wallet credit with a unique reference `payid:<order_public_id>`.
9. Update the wallet balance and order status.
10. Insert the immutable review action with before/after status and actor ID.
11. Commit; only then send a notification.

If the unique ledger reference already exists, treat the request as an idempotent replay and return the existing approved outcome. Do not blindly retry a failed transaction without checking the order and ledger state.

## Admin workflow

### Queue

The admin screen should show only server-filtered orders, with pagination and explicit counts for `pending`, `under_review`, `approved`, `rejected`, and `expired`. Display the order reference, user display name/email as needed, pack snapshot, amount, age, claimed transfer time, and evidence availability. Never expose secrets or private object-storage URLs directly to the client.

### Review

An admin opens an order, claims it for review, and sees the order snapshot beside the user submission. Evidence is served through a short-lived, authorization-checked download endpoint. The reviewer chooses approve, reject, or return for more information, and must supply a controlled reason for rejection or a note for exceptions.

For high-value orders, require a second reviewer. Do not let the same user create and approve an order if that user has an elevated support role.

### After approval

The server shows the new wallet balance and immutable order result. Send a notification only after commit. Include the order reference and token amount, but never include internal database IDs, secrets, or stored evidence links.

### Reconciliation

Provide an admin export with order reference, amount, currency, status, timestamps, reviewer, and ledger reference. Redact or omit sender data and evidence by default. Exports should be permission-checked, logged, and expire quickly.

## API controls

- `GET /wallet/payidCatalog`: public pack catalog and configured recipient only when intentionally public; never return secrets or internal configuration metadata.
- `POST /wallet/payidOrders`: authenticated; accepts only `packId`; apply rate limits and per-user pending-order limits.
- `POST /wallet/payidOrders/:id/submissions`: authenticated owner only; validate ownership, amount, file type, file size, and expiry.
- `GET /wallet/payidOrders`: authenticated owner only; return that user’s orders with redacted fields.
- `GET /admin/payidOrders`: reviewer role only; server-side pagination, filtering, and audit logging.
- `POST /admin/payidOrders/:id/review`: reviewer role only; strict transition and idempotency checks.
- `GET /admin/payidOrders/:id/evidence`: reviewer role only; short-lived signed response or streamed private object.

Apply CSRF protection where cookie authentication is used, rate-limit mutations, validate all IDs and enums, and use structured request IDs in logs.

## Operational safeguards

- Run an expiry job that marks stale `pending` orders as `expired` and writes an audit action.
- Alert on repeated approval failures, duplicate-reference conflicts, unusual approval volume, and large manual adjustments.
- Keep audit logs append-only and retain them according to the business/legal retention policy.
- Encrypt private evidence at rest and delete it on a documented schedule.
- Back up the database and periodically test restoring order, audit, wallet, and ledger consistency.
- Provide a support-only read path; support must not have approval or wallet-adjustment permission by default.

## Fit with the current Lumen Live implementation

The current implementation has the core safeguards in place: a unique order reference, immutable submission and review actions, explicit transfer evidence, a bounded 24-hour expiry window, an under-review claim state, admin-only procedures, row locking during review, server-side queue pagination, and a transaction that credits the wallet exactly once through the unique wallet transaction reference. Remaining hardening work includes least-privilege reviewer roles, a dedicated correction/reversal workflow, short-lived private receipt downloads if file evidence is introduced, and operational alerting or scheduled expiry execution beyond queue-triggered reconciliation.
