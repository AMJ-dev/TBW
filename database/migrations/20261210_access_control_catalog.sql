-- Editable page/action catalog for access control.
-- Apply after 20261210_access_control.sql.

ALTER TABLE `access_group_permissions`
  MODIFY COLUMN `action_key` varchar(50) NOT NULL;

CREATE TABLE `access_control_page_catalog` (
  `id` char(36) NOT NULL,
  `scope` enum('system','organisation') NOT NULL,
  `scope_owner` char(36) NOT NULL DEFAULT '',
  `page_key` varchar(100) NOT NULL,
  `name` varchar(120) NOT NULL,
  `route_path` varchar(255) NOT NULL,
  `api_path` varchar(255) NOT NULL,
  `actions_json` json NOT NULL,
  `is_custom` tinyint(1) NOT NULL DEFAULT 0,
  `created_by` char(36) NOT NULL,
  `updated_by` char(36) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_access_page_scope_key` (`scope`,`scope_owner`,`page_key`),
  KEY `idx_access_page_route` (`scope`,`scope_owner`,`route_path`),
  KEY `idx_access_page_api` (`scope`,`scope_owner`,`api_path`),
  CONSTRAINT `fk_access_page_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`),
  CONSTRAINT `fk_access_page_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
