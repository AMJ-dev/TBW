ALTER TABLE `credit_applications`
  ADD COLUMN `repayment_due_at` date DEFAULT NULL AFTER `reviewed_at`,
  ADD COLUMN `overdue_at` datetime DEFAULT NULL AFTER `repayment_due_at`,
  ADD KEY `idx_credit_application_due_status` (`status`, `repayment_due_at`);
