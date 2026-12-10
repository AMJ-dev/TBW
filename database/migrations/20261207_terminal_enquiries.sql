CREATE TABLE IF NOT EXISTS `terminal_enquiries` (
  `id` char(36) NOT NULL,
  `reference` varchar(40) NOT NULL,
  `contact_name` varchar(150) NOT NULL,
  `company_name` varchar(255) DEFAULT NULL,
  `email` varchar(254) NOT NULL,
  `phone` varchar(50) NOT NULL,
  `enquiry_type` varchar(100) NOT NULL,
  `message` text NOT NULL,
  `status` enum('NEW','IN_PROGRESS','RESPONDED','CLOSED') NOT NULL DEFAULT 'NEW',
  `assigned_user_id` char(36) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_terminal_enquiries_reference` (`reference`),
  KEY `idx_terminal_enquiries_status_created` (`status`,`created_at`),
  KEY `idx_terminal_enquiries_email_created` (`email`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
