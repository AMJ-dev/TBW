<?php
    require_once dirname(__DIR__, 2) . "/include/verify-user.php";

    try {
        $q = $conn->prepare("SELECT id, base_currency, vat_rate, fob_levy_rate, port_development_surcharge_rate, etls_levy_rate FROM financial_configuration WHERE config_key = :config_key LIMIT 1");
        $q->bindValue(":config_key", "default", PDO::PARAM_STR);
        $q->execute();
        $config = $q->fetch(PDO::FETCH_ASSOC);

        $chargeRules = [];
        try {
            $chargeQuery = $conn->query("SELECT charge_key, charge_name, category, unit_basis, container_size, amount, currency, is_active FROM finance_charge_rules ORDER BY category, charge_name, CASE container_size WHEN '20FT' THEN 1 WHEN '40FT' THEN 2 ELSE 3 END");
            $chargeRules = $chargeQuery->fetchAll(PDO::FETCH_ASSOC);
        } catch (Throwable $e) {
            error_log("Terminal charge tariff is not available; apply the shipment terminal billing migration: " . $e->getMessage());
        }
        foreach ($chargeRules as &$rule) {
            $rule["amount"] = (float) $rule["amount"];
            $rule["is_active"] = (bool) $rule["is_active"];
        }
        unset($rule);

        $financialConfig = $config ? [
            "id" => $config["id"],
            "base_currency" => $config["base_currency"],
            "vat_rate" => (float) $config["vat_rate"],
            "fob_levy_rate" => (float) $config["fob_levy_rate"],
            "port_development_surcharge_rate" => (float) $config["port_development_surcharge_rate"],
            "etls_levy_rate" => (float) $config["etls_levy_rate"]
        ] : [
            "base_currency" => "NGN",
            "vat_rate" => 7.5,
            "fob_levy_rate" => 0,
            "port_development_surcharge_rate" => 0,
            "etls_levy_rate" => 0
        ];

        echo json_encode([
            "error" => false,
            "data" => "Financial and terminal charge configuration loaded successfully",
            "code" => [...$financialConfig, "charge_rules" => $chargeRules]
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    } catch (Throwable $e) {
        error_log("Financial configuration fetch failed: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(["error" => true, "data" => "Unable to load financial configuration", "code" => null]);
    }
