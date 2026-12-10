-- Named access groups for terminal operators and organisation users.
-- Apply once to the existing database after taking a database backup.

ALTER TABLE `users`
  ADD COLUMN `is_organisation_admin` tinyint(1) NOT NULL DEFAULT 0 AFTER `organisation_id`,
  ADD COLUMN `access_group_id` char(36) DEFAULT NULL AFTER `is_organisation_admin`,
  ADD COLUMN `access_control_enabled` tinyint(1) NOT NULL DEFAULT 0 AFTER `access_group_id`,
  ADD KEY `idx_user_access_group` (`access_group_id`);

CREATE TABLE `access_groups` (
  `id` char(36) NOT NULL,
  `scope` enum('system','organisation') NOT NULL,
  `organisation_id` char(36) DEFAULT NULL,
  `name` varchar(100) NOT NULL,
  `created_by` char(36) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_access_group_org_name` (`scope`,`organisation_id`,`name`),
  KEY `idx_access_group_organisation` (`organisation_id`),
  CONSTRAINT `fk_access_group_organisation` FOREIGN KEY (`organisation_id`) REFERENCES `organisations` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_access_group_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `access_group_permissions` (
  `access_group_id` char(36) NOT NULL,
  `page_key` varchar(100) NOT NULL,
  `action_key` enum('view','add','edit','delete') NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`access_group_id`,`page_key`,`action_key`),
  KEY `idx_access_group_permission_page` (`page_key`,`action_key`),
  CONSTRAINT `fk_access_group_permission_group` FOREIGN KEY (`access_group_id`) REFERENCES `access_groups` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `users`
  ADD CONSTRAINT `fk_user_access_group` FOREIGN KEY (`access_group_id`) REFERENCES `access_groups` (`id`) ON DELETE SET NULL;

-- Preserve organisation owner access in the explicit admin flag before the
-- legacy role tables are removed by the follow-up migration.
UPDATE `users` u
INNER JOIN `organisation_members` om ON om.user_id = u.id
INNER JOIN `roles` r ON r.id = om.role_id AND r.scope = 'organisation' AND r.role_key = 'organisation_owner'
SET u.is_organisation_admin = 1
WHERE u.account_type = 'organisation';
