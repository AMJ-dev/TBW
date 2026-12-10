ALTER TABLE `finance_payments`
  ADD COLUMN `credit_application_id` varchar(100) DEFAULT NULL AFTER `invoice_id`,
  ADD KEY `idx_finance_payment_credit_application_status` (`credit_application_id`, `status`),
  ADD CONSTRAINT `fk_finance_payment_credit_application`
    FOREIGN KEY (`credit_application_id`) REFERENCES `credit_applications` (`id`);
