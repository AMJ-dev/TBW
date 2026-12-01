<?php
    require_once dirname(__DIR__, 2) . "/include/verify-user.php";

    try {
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
        ");
        $q->bindValue(":config_key", "default", PDO::PARAM_STR);
        $q->execute();
        $config = $q->fetch(PDO::FETCH_ASSOC);

        if (!$config) {
            echo json_encode([
                "error" => false,
                "data" => "Import charge configuration loaded successfully",
                "code" => [
                    "base_currency" => "NGN",
                    "vat_rate" => 7.5,
                    "fob_levy_rate" => 0,
                    "port_development_surcharge_rate" => 0,
                    "etls_levy_rate" => 0
                ]
            ]);
            exit;
        }

        echo json_encode([
            "error" => false,
            "data" => "Import charge configuration loaded successfully",
            "code" => [
                "id" => $config["id"],
                "base_currency" => $config["base_currency"],
                "vat_rate" => (float) $config["vat_rate"],
                "fob_levy_rate" => (float) $config["fob_levy_rate"],
                "port_development_surcharge_rate" => (float) $config["port_development_surcharge_rate"],
                "etls_levy_rate" => (float) $config["etls_levy_rate"]
            ]
        ]);
    } catch (Throwable $e) {
        error_log("Financial configuration fetch failed: " . $e->getMessage());

        http_response_code(500);

        echo json_encode([
            "error" => true,
            "data" => "Unable to load import charge configuration",
            "code" => null
        ]);
    }
