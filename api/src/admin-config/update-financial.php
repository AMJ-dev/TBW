<?php
require_once dirname(__DIR__, 2) . "/finance/common.php";
finance_require_system_user();

$chargeRulesRaw = $_POST["charge_rules"] ?? null;
$submittedChargeRules = null;
if ($chargeRulesRaw !== null) {
    if (($my_details->account_type ?? "") !== "system" || !(bool)($my_details->is_system_admin ?? false)) {
        finance_reply(true, "Only a system administrator can edit terminal charge tariffs.", null, 403);
    }

    $submittedChargeRules = is_array($chargeRulesRaw) ? $chargeRulesRaw : json_decode((string) $chargeRulesRaw, true);
    if (!is_array($submittedChargeRules) || !$submittedChargeRules) {
        finance_reply(true, "Submit the complete terminal charge tariff.", null, 422);
    }
    $seenRules = [];
    foreach ($submittedChargeRules as $rule) {
        $chargeKey = trim((string) ($rule["charge_key"] ?? ""));
        $containerSize = strtoupper(trim((string) ($rule["container_size"] ?? "")));
        $amount = $rule["amount"] ?? null;
        $signature = $chargeKey . "|" . $containerSize;
        if (!preg_match('/^[a-z0-9_]{1,80}$/i', $chargeKey) || !in_array($containerSize, ["ALL", "20FT", "40FT"], true) || isset($seenRules[$signature]) || !is_numeric($amount) || !is_finite((float) $amount) || (float) $amount <= 0 || (float) $amount > 99999999999999.99) {
            finance_reply(true, "Each terminal charge needs a unique configured key, container basis, and positive rate.", null, 422);
        }
        $seenRules[$signature] = number_format((float) $amount, 2, ".", "");
    }
    $submittedChargeRules = $seenRules;
}

    try {
        $baseCurrency = strtoupper(trim((string) ($_POST["base_currency"] ?? "")));
        $vatRate = $_POST["vat_rate"] ?? null;
        $fobLevyRate = $_POST["fob_levy_rate"] ?? null;
        $portDevelopmentSurchargeRate = $_POST["port_development_surcharge_rate"] ?? null;
        $etlsLevyRate = $_POST["etls_levy_rate"] ?? null;
        $changeReason = trim((string) ($_POST["change_reason"] ?? ""));

        if (!in_array($baseCurrency, ["NGN", "USD", "GBP", "EUR"], true)) {
            throw new InvalidArgumentException("Select a valid base currency.");
        }

        $rates = [
            "VAT rate" => $vatRate,
            "FOB Levy rate" => $fobLevyRate,
            "Port Development Surcharge rate" => $portDevelopmentSurchargeRate,
            "ETLS Levy rate" => $etlsLevyRate
        ];

        foreach ($rates as $label => $rate) {
            if (!is_numeric($rate) || !is_finite((float) $rate) || (float) $rate < 0 || (float) $rate > 100) {
                throw new InvalidArgumentException($label . " must be between 0 and 100.");
            }
        }

        if ($changeReason === "") {
            throw new InvalidArgumentException("Enter a reason for the configuration change.");
        }

        if (mb_strlen($changeReason) > 500) {
            throw new InvalidArgumentException("Change reason cannot exceed 500 characters.");
        }

        $newValues = [
            "base_currency" => $baseCurrency,
            "vat_rate" => (float) $vatRate,
            "fob_levy_rate" => (float) $fobLevyRate,
            "port_development_surcharge_rate" => (float) $portDevelopmentSurchargeRate,
            "etls_levy_rate" => (float) $etlsLevyRate
        ];

        $conn->beginTransaction();

        $q = $conn->prepare("
            SELECT
                id,
                base_currency,
                vat_rate,
                fob_levy_rate,
                port_development_surcharge_rate,
                etls_levy_rate
            FROM financial_configuration
            WHERE config_key = :config_key
            LIMIT 1
            FOR UPDATE
        ");
        $q->bindValue(":config_key", "default", PDO::PARAM_STR);
        $q->execute();

        $existing = $q->fetch(PDO::FETCH_ASSOC);
        $oldValues = $existing ?: null;
        $configurationId = $existing["id"] ?? generateId();

        $oldChargeRules = [];
        if ($submittedChargeRules !== null) {
            $ruleQuery = $conn->query("SELECT charge_key, container_size, amount FROM finance_charge_rules ORDER BY charge_key, container_size FOR UPDATE");
            $existingRules = $ruleQuery->fetchAll(PDO::FETCH_ASSOC);
            if (count($existingRules) !== count($submittedChargeRules)) {
                throw new InvalidArgumentException("The terminal charge tariff changed. Reload the page and try again.");
            }

            $updateRule = $conn->prepare("UPDATE finance_charge_rules SET amount = :amount, updated_at = CURRENT_TIMESTAMP WHERE charge_key = :charge_key AND container_size = :container_size");
            foreach ($existingRules as $rule) {
                $signature = (string) $rule["charge_key"] . "|" . strtoupper((string) $rule["container_size"]);
                if (!array_key_exists($signature, $submittedChargeRules)) {
                    throw new InvalidArgumentException("The terminal charge tariff changed. Reload the page and try again.");
                }
                $oldChargeRules[$signature] = (float) $rule["amount"];
                $updateRule->execute([
                    ":amount" => $submittedChargeRules[$signature],
                    ":charge_key" => $rule["charge_key"],
                    ":container_size" => $rule["container_size"]
                ]);
            }
            $newValues["charge_rules"] = $submittedChargeRules;
        }
        $oldAuditValues = $submittedChargeRules !== null
            ? ["financial_configuration" => $oldValues, "charge_rules" => $oldChargeRules]
            : $oldValues;
        if ($existing) {
            $q = $conn->prepare("
                UPDATE financial_configuration
                SET
                    base_currency = :base_currency,
                    vat_rate = :vat_rate,
                    fob_levy_rate = :fob_levy_rate,
                    port_development_surcharge_rate = :port_development_surcharge_rate,
                    etls_levy_rate = :etls_levy_rate,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id
            ");
        } else {
            $q = $conn->prepare("
                INSERT INTO financial_configuration (
                    id,
                    config_key,
                    base_currency,
                    vat_rate,
                    fob_levy_rate,
                    port_development_surcharge_rate,
                    etls_levy_rate
                ) VALUES (
                    :id,
                    :config_key,
                    :base_currency,
                    :vat_rate,
                    :fob_levy_rate,
                    :port_development_surcharge_rate,
                    :etls_levy_rate
                )
            ");
            $q->bindValue(":id", $configurationId, PDO::PARAM_STR);
            $q->bindValue(":config_key", "default", PDO::PARAM_STR);
        }

        $q->bindValue(":base_currency", $baseCurrency, PDO::PARAM_STR);
        $q->bindValue(":vat_rate", (float) $vatRate);
        $q->bindValue(":fob_levy_rate", (float) $fobLevyRate);
        $q->bindValue(":port_development_surcharge_rate", (float) $portDevelopmentSurchargeRate);
        $q->bindValue(":etls_levy_rate", (float) $etlsLevyRate);

        if ($existing) {
            $q->bindValue(":id", $configurationId, PDO::PARAM_STR);
        }

        $q->execute();

        $actorId = $my_details->id ?? null;

        $q = $conn->prepare("
            INSERT INTO activity_logs (
                id,
                actor_id,
                category,
                action,
                entity_type,
                entity_id,
                description,
                reason,
                old_values,
                new_values,
                metadata,
                severity,
                created_at
            ) VALUES (
                :id,
                :actor_id,
                :category,
                :action,
                :entity_type,
                :entity_id,
                :description,
                :reason,
                :old_values,
                :new_values,
                :metadata,
                :severity,
                CURRENT_TIMESTAMP
            )
        ");

        $q->bindValue(":id", generateId(), PDO::PARAM_STR);
        $q->bindValue(":actor_id", $actorId, $actorId === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
        $q->bindValue(":category", "CONFIGURATION", PDO::PARAM_STR);
        $q->bindValue(":action", $existing ? "FINANCIAL_CONFIGURATION_UPDATED" : "FINANCIAL_CONFIGURATION_CREATED", PDO::PARAM_STR);
        $q->bindValue(":entity_type", "FINANCIAL_CONFIGURATION", PDO::PARAM_STR);
        $q->bindValue(":entity_id", $configurationId, PDO::PARAM_STR);
        $q->bindValue(
            ":description",
            $submittedChargeRules !== null
                ? "Financial and terminal charge configuration updated."
                : ($existing ? "Import charge configuration updated." : "Import charge configuration created."),
            PDO::PARAM_STR
        );
        $q->bindValue(":reason", $changeReason, PDO::PARAM_STR);
        $q->bindValue(
            ":old_values",
            $oldAuditValues === null ? null : json_encode($oldAuditValues, JSON_THROW_ON_ERROR),
            $oldAuditValues === null ? PDO::PARAM_NULL : PDO::PARAM_STR
        );
        $q->bindValue(":new_values", json_encode($newValues, JSON_THROW_ON_ERROR), PDO::PARAM_STR);
        $q->bindValue(
            ":metadata",
            json_encode([
                "source_table" => "financial_configuration",
                "configuration_id" => $configurationId
            ], JSON_THROW_ON_ERROR),
            PDO::PARAM_STR
        );
        $q->bindValue(":severity", "INFO", PDO::PARAM_STR);
        $q->execute();

        $conn->commit();

        echo json_encode([
            "error" => false,
            "data" => "Import charge configuration saved successfully",
            "code" => [
                "configuration_id" => $configurationId,
                ...$newValues
            ]
        ]);
    } catch (InvalidArgumentException $e) {
        if (isset($conn) && $conn instanceof PDO && $conn->inTransaction()) {
            $conn->rollBack();
        }

        echo json_encode([
            "error" => true,
            "data" => $e->getMessage(),
            "code" => null
        ]);
    } catch (Throwable $e) {
        if (isset($conn) && $conn instanceof PDO && $conn->inTransaction()) {
            $conn->rollBack();
        }

        error_log("Financial configuration update failed: " . $e->getMessage());

        http_response_code(500);

        echo json_encode([
            "error" => true,
            "data" => "Unable to save import charge configuration",
            "code" => null
        ]);
    }
