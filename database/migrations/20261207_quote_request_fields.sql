ALTER TABLE `portal_quote_requests`
    ADD COLUMN `storage_duration_days` int(10) unsigned DEFAULT NULL AFTER `expected_arrival`,
    ADD COLUMN `valuation_basis` enum('CIF','FOB','EXW','OTHER') DEFAULT NULL AFTER `storage_duration_days`,
    ADD COLUMN `valuation_currency` char(3) NOT NULL DEFAULT 'USD' AFTER `valuation_basis`,
    ADD COLUMN `freight_cost` decimal(18,2) DEFAULT NULL AFTER `valuation_currency`,
    ADD COLUMN `insurance_cost` decimal(18,2) DEFAULT NULL AFTER `freight_cost`;
