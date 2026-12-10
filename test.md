# Role-Based Access Control (RBAC) Specification — Operator & Organisation

Build a Role-Based Access Control (RBAC) system and management UI that applies to both the **Operator** and **Organisation** portals.

---

## 1. Core Concepts & Hierarchy

* **Access Roles (Access Controls):** Named permission profiles created by administrators (e.g., `"Gate In"`). Each role defines granular permissions across pages and actions (`view`, `create/add`, `edit`, `delete`).
* **Single-Role Assignment:** A user can be assigned to **at most one** Access Role at a time.
* **Super Admin / Bypass Rules:**
  * **Platform Admin (`Trinu Admin`)** and **Organisation Admin** have unrestricted access to all pages and actions across their scope.
  * Super Admins bypass all RBAC checks and **cannot be assigned** to an Access Role (exclude them from the role-assignment user picker).

---

## 2. Database & User Schema Changes

* Add a boolean column `is_org_admin` (default: `false`) to the `users` table (or equivalent user-organisation membership table).
* **Organisation Creation Flow:** Automatically set `is_org_admin = true` for the user who creates an organisation.
* Store role definitions (name, scope: `operator` | `organisation`, permissions map) and map each non-admin user to a single `role_id` (nullable).

---

## 3. Access Control Management UI

Create an **Access Control** page for both Operator and Organisation admins with the following capabilities:

1. **Create & Edit Roles:**
   * Input field for the **Role Name** (e.g., `"Gate In"`).
   * Display a structured matrix/checklist of **all pages** in the respective portal, with checkboxes for each page's available actions (`View Page`, `Add / Create`, `Edit`, `Delete`, plus any page-specific actions).
   * Support editing an existing role's name, permissions, and assigned users.
2. **Assign Users to a Role:**
   * Allow admins to assign users to a role.
   * Enforce the one-role-per-user rule (if a user already belongs to another role, either disable them with a badge showing their current role or confirm reassignment).
   * Exclude `is_org_admin` and `Trinu Admin` users from the selectable user list.
3. **Delete Role with Name Confirmation:**
   * When deleting an Access Role, open a confirmation modal requiring the admin to **type the exact role name** before enabling the confirm-delete button.
   * Handle users currently assigned to the deleted role (e.g., set their `role_id` to `null` / unassigned).

---

## 4. Enforcement Rules (Frontend & Backend)

* **Route & Navigation Guards:** Hide sidebar/menu links and block direct URL access to pages where the user lacks `view` permission.
* **Action / UI Guards:** Conditionally render or disable buttons and interactive controls (`Add`, `Edit`, `Delete`, etc.) based on the user's granted permissions for that page.
* **API / Server Enforcement:** Validate permissions on the backend for every endpoint so restricted actions cannot be bypassed via direct API calls.
* **Extensibility Convention:** Whenever any new page, button, or action is added to either the Operator or Organisation portal in the future, register it in the central permissions registry so it automatically appears in the Access Control matrix.