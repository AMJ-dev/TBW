-- Replace the legacy RBAC tables with explicit administrator flags and the
-- application page/action access groups. Keep a fresh database backup before
-- applying this migration; the role tables and their assignments are dropped.

ALTER TABLE `access_group_permissions`
  MODIFY COLUMN `action_key` varchar(64) NOT NULL;

ALTER TABLE `users`
  ADD COLUMN `is_system_admin` tinyint(1) NOT NULL DEFAULT 0 AFTER `account_type`;

UPDATE `users` u
INNER JOIN `roles` r ON r.id = u.system_role_id
SET u.is_system_admin = (r.scope = 'system' AND r.role_key = 'system_admin');

UPDATE `users` u
INNER JOIN `organisation_members` om ON om.user_id = u.id
INNER JOIN `roles` r ON r.id = om.role_id
SET u.is_organisation_admin = 1
WHERE u.account_type = 'organisation'
  AND r.scope = 'organisation'
  AND r.role_key = 'organisation_owner';

ALTER TABLE `organisation_members`
  DROP FOREIGN KEY `fk_member_role`,
  DROP INDEX `idx_member_role`,
  DROP COLUMN `role_id`;

ALTER TABLE `users`
  DROP FOREIGN KEY `fk_user_system_role`,
  DROP INDEX `idx_user_system_role`,
  DROP COLUMN `system_role_id`;

DROP TABLE `role_permissions`;
DROP TABLE `permissions`;
DROP TABLE `roles`;
