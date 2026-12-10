# Database migrations

For a fresh local install, import `database/tbw.sql` first, then apply the migrations below once to the imported database. For an existing install, take a database backup before applying migrations. Do not run the access-control migrations alphabetically: the access-group schema must exist before its catalog, and both must exist before the legacy role tables are removed.

The quote request migration stores the storage duration and valuation details collected by the public quote form. It targets the MariaDB/MySQL schema shipped with this project.

The terminal enquiries migration creates the persisted public enquiry inbox used by `/contact` and the system administration screen.

The finance ledger migration creates invoice and payment records for the internal billing and receipt reconciliation screens. Recorded receipts do not reduce invoice balances until they are reconciled.

The public document verification migration records hashed verification attempts for terminal-issued gate passes. It does not retain the submitted pass code.

The portal shipment holds migration adds an auditable hold and release register used by operations, configured storage accrual pauses, and gate-out checks.

The shipment terminal billing migration seeds the editable terminal charge tariff and stores invoice line items against the shipment, bill of lading, and selected containers.

The Flutterwave payments and overstay migration stores proof-of-payment uploads, verified provider transaction identifiers, and invoice links for daily storage charges. Apply it once after the finance ledger and shipment terminal billing migrations.

The credit application payments migration adds an optional credit-application reference to the payment ledger. Apply it once after the finance ledger migration so organisations can submit bank transfers or verified card payments directly against an approved application.

The access control migration adds named operator and organisation access groups, page/action grants, the single-group user assignment, and an organisation administrator flag. Apply `20261210_access_control.sql` once after creating a database backup; organisation owners are marked as administrators before their legacy role records are removed.

The access control catalog migration makes the action keys extensible and stores administrator edits to built-in pages plus newly registered page/API routes. Apply `20261210_access_control_catalog.sql` after the access control migration. Every custom page requires both an application route and an API path prefix so both layers can enforce its permissions.

Finally, apply `20261210_remove_legacy_roles.sql`. It copies system-admin status to `users.is_system_admin`, removes role IDs from users and organisation memberships, then drops the legacy `roles`, `permissions`, and `role_permissions` tables. The named access groups and their page/action grants remain in `access_groups` and `access_group_permissions`.
