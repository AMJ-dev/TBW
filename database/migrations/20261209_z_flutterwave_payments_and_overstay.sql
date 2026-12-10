ALTER TABLE `finance_payments`
  ADD COLUMN `proof_of_payment` varchar(500) DEFAULT NULL AFTER `bank_reference`,
  ADD COLUMN `provider_transaction_id` varchar(120) DEFAULT NULL AFTER `proof_of_payment`,
  ADD UNIQUE KEY `uq_finance_payment_provider_transaction` (`provider_transaction_id`);

ALTER TABLE `storage_container_daily_charges`
  ADD COLUMN `invoice_id` char(36) DEFAULT NULL AFTER `waived_by`,
  ADD KEY `idx_storage_daily_charge_invoice` (`invoice_id`),
  ADD CONSTRAINT `fk_storage_daily_charge_invoice`
    FOREIGN KEY (`invoice_id`) REFERENCES `finance_invoices` (`id`) ON DELETE SET NULL;

ALTER TABLE `finance_invoice_items`
  ADD COLUMN `storage_charge_id` char(36) DEFAULT NULL AFTER `container_id`,
  ADD UNIQUE KEY `uq_finance_invoice_item_storage_charge` (`storage_charge_id`),
  ADD CONSTRAINT `fk_finance_invoice_item_storage_charge`
    FOREIGN KEY (`storage_charge_id`) REFERENCES `storage_container_daily_charges` (`id`) ON DELETE SET NULL;

UPDATE `integration_adapters`
SET `description` = 'Accept secure card payments through Flutterwave.'
WHERE `adapter_key` = 'payment_gateway';

UPDATE `integration_adapters`
SET `fields` = JSON_SET(
  `fields`,
  '$[0].label', 'Flutterwave private key',
  '$[0].placeholder', 'FLWSECK-…',
  '$[1].label', 'Flutterwave public key',
  '$[1].placeholder', 'FLWPUBK-…'
)
WHERE `adapter_key` = 'payment_gateway';

UPDATE `integration_adapters`
SET `fields` = JSON_ARRAY_APPEND(
  `fields`,
  '$',
  JSON_OBJECT(
    'key', 'webhook_secret',
    'label', 'Flutterwave webhook secret hash',
    'placeholder', 'Enter the webhook secret hash from Flutterwave',
    'kind', 'password',
    'required', false,
    'secret', true
  )
)
WHERE `adapter_key` = 'payment_gateway'
  AND JSON_SEARCH(`fields`, 'one', 'webhook_secret', NULL, '$[*].key') IS NULL;
UPDATE storage_container_daily_charges d
LEFT JOIN (
  SELECT daily_charge_id, SUM(amount) AS allocated_amount
  FROM storage_charge_allocations
  GROUP BY daily_charge_id
) a ON a.daily_charge_id = d.id
SET d.amount_paid = LEAST(d.daily_amount, COALESCE(a.allocated_amount, 0)),
    d.amount_outstanding = GREATEST(d.daily_amount - COALESCE(a.allocated_amount, 0), 0),
    d.payment_status = CASE
      WHEN d.waived_at IS NOT NULL THEN 'WAIVED'
      WHEN d.daily_amount - COALESCE(a.allocated_amount, 0) <= 0 THEN 'PAID'
      WHEN COALESCE(a.allocated_amount, 0) > 0 THEN 'PARTIALLY_PAID'
      ELSE 'UNPAID'
    END,
    d.paid_at = CASE
      WHEN d.daily_amount - COALESCE(a.allocated_amount, 0) <= 0 THEN COALESCE(d.paid_at, CURRENT_TIMESTAMP)
      ELSE NULL
    END
WHERE d.payment_status IN ('UNPAID', 'PARTIALLY_PAID')
  AND d.waived_at IS NULL;
