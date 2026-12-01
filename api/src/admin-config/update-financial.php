<?php
    require_once dirname(__DIR__, 2) . "/include/verify-user.php";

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
            $existing ? "Import charge configuration updated." : "Import charge configuration created.",
            PDO::PARAM_STR
        );
        $q->bindValue(":reason", $changeReason, PDO::PARAM_STR);
        $q->bindValue(
            ":old_values",
            $oldValues === null ? null : json_encode($oldValues, JSON_THROW_ON_ERROR),
            $oldValues === null ? PDO::PARAM_NULL : PDO::PARAM_STR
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
