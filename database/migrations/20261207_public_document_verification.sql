CREATE TABLE IF NOT EXISTS `public_document_verification_events` (
  `id` char(36) NOT NULL,
  `verification_code_hash` char(64) NOT NULL,
  `outcome` enum('MATCHED','NOT_FOUND') NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_public_verification_code_hash` (`verification_code_hash`),
  KEY `idx_public_verification_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
