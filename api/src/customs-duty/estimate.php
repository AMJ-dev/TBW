<?php
    require_once dirname(__DIR__, 2) . "/include/set-header.php";

    try {
        if ($_SERVER["REQUEST_METHOD"] !== "POST") {
            http_response_code(405);
            echo json_encode([
                "error" => true,
                "data" => "Method not allowed.",
                "code" => null
            ]);
            exit;
        }

        $items = $_POST["items"] ?? [];

        if (is_string($items)) {
            $items = json_decode($items, true);
        }

        if (!is_array($items) || count($items) === 0) {
            http_response_code(422);
            echo json_encode([
                "error" => true,
                "data" => "Add at least one item to calculate customs duty.",
                "code" => null
            ]);
            exit;
        }

        if (count($items) > 100) {
            http_response_code(422);
            echo json_encode([
                "error" => true,
                "data" => "A maximum of 100 items can be calculated at once.",
                "code" => null
            ]);
            exit;
        }

        $currency = strtoupper(trim((string) ($_POST["currency"] ?? "")));

        if (!in_array($currency, ["NGN", "USD"], true)) {
            throw new InvalidArgumentException("Select a valid currency (NGN or USD).");
        }

        $sendEmail = filter_var(
            $_POST["send_email"] ?? false,
            FILTER_VALIDATE_BOOLEAN
        );

        $customerName = trim((string) ($_POST["customer_name"] ?? ""));
        $customerEmail = trim((string) ($_POST["customer_email"] ?? ""));

        if ($sendEmail) {
            if ($customerName === "" || strlen($customerName) > 150) {
                throw new InvalidArgumentException("Enter a valid name for email delivery.");
            }

            if (
                $customerEmail === "" ||
                strlen($customerEmail) > 254 ||
                !filter_var($customerEmail, FILTER_VALIDATE_EMAIL)
            ) {
                throw new InvalidArgumentException("Enter a valid email address for delivery.");
            }
        }

        $totalDeclaredValue = 0.0;
        $totalCustomsDuty = 0.0;
        $breakdown = [];
        $today = date("Y-m-d");

        $tariffQuery = $conn->prepare("
            SELECT
                id,
                hs_code,
                description,
                rate_type,
                rate,
                unit,
                import_duty,
                vat,
                levy,
                status,
                effective_from,
                effective_to
            FROM customs_tariffs
            WHERE id = :id
            AND hs_code = :hs_code
            AND status = 'ACTIVE'
            AND effective_from <= :today
            AND (effective_to IS NULL OR effective_to >= :today_end)
            LIMIT 1
        ");

        foreach ($items as $index => $item) {
            $itemNumber = $index + 1;

            if (!is_array($item)) {
                throw new InvalidArgumentException("Item {$itemNumber} is invalid.");
            }

            $tariffId = trim((string) ($item["customs_tariff_id"] ?? ""));
            $hsCode = trim((string) ($item["hs_code"] ?? ""));
            $quantity = $item["quantity"] ?? null;
            $unitValue = $item["unit_value"] ?? null;

            if ($tariffId === "" || $hsCode === "") {
                throw new InvalidArgumentException(
                    "Select a valid HS code for item {$itemNumber}."
                );
            }

            if (
                !is_numeric($quantity) ||
                !is_finite((float) $quantity) ||
                (float) $quantity <= 0
            ) {
                throw new InvalidArgumentException(
                    "Quantity for item {$itemNumber} must be greater than zero."
                );
            }

            if (
                !is_numeric($unitValue) ||
                !is_finite((float) $unitValue) ||
                (float) $unitValue < 0
            ) {
                throw new InvalidArgumentException(
                    "Unit value for item {$itemNumber} must be zero or greater."
                );
            }

            $quantity = (float) $quantity;
            $unitValue = (float) $unitValue;

            $tariffQuery->execute([
                ":id" => $tariffId,
                ":hs_code" => $hsCode,
                ":today" => $today,
                ":today_end" => $today
            ]);

            $tariff = $tariffQuery->fetch(PDO::FETCH_ASSOC);

            if (!$tariff) {
                throw new InvalidArgumentException(
                    "The selected tariff for item {$itemNumber} is inactive, expired, not yet effective, or does not match the HS code."
                );
            }

            $declaredValue = round($quantity * $unitValue, 2);
            $rateType = strtoupper((string) $tariff["rate_type"]);
            $tariffRate = null;
            $dutyAmount = 0.0;

            if ($rateType === "PERCENTAGE") {
                $tariffRate = $tariff["import_duty"] !== null
                    ? (float) $tariff["import_duty"]
                    : (float) $tariff["rate"];

                if (
                    !is_finite($tariffRate) ||
                    $tariffRate < 0 ||
                    $tariffRate > 100
                ) {
                    throw new RuntimeException(
                        "The import duty rate for HS code {$hsCode} is invalid."
                    );
                }

                $dutyAmount = round(
                    $declaredValue * ($tariffRate / 100),
                    2
                );

            } elseif ($rateType === "FIXED") {
                $tariffRate = (float) $tariff["rate"];

                if (!is_finite($tariffRate) || $tariffRate < 0) {
                    throw new RuntimeException(
                        "The fixed tariff rate for HS code {$hsCode} is invalid."
                    );
                }

                $dutyAmount = round($quantity * $tariffRate, 2);

            } else {
                throw new RuntimeException(
                    "The tariff rate type for HS code {$hsCode} is not supported."
                );
            }

            $totalDeclaredValue += $declaredValue;
            $totalCustomsDuty += $dutyAmount;

            $breakdown[] = [
                "hs_code" => (string) $tariff["hs_code"],
                "description" => (string) $tariff["description"],
                "quantity" => $quantity,
                "unit_value" => round($unitValue, 2),
                "currency" => $currency,
                "customs_value" => $declaredValue,
                "rate_type" => $rateType,
                "duty_rate" => $tariffRate,
                "customs_duty" => $dutyAmount,
                "vat_rate" => $tariff["vat"] !== null
                    ? (float) $tariff["vat"]
                    : null,
                "levy_rate" => $tariff["levy"] !== null
                    ? (float) $tariff["levy"]
                    : null,
                "tariff_unit" => (string) $tariff["unit"]
            ];
        }

        $totalDeclaredValue = round($totalDeclaredValue, 2);
        $totalCustomsDuty = round($totalCustomsDuty, 2);

        $emailSent = false;
        $emailMessage = null;

        if ($sendEmail) {
            try {
                if (!function_exists("send_email")) {
                    throw new RuntimeException("Email service is unavailable.");
                }

                $escape = static function ($value) {
                    return htmlspecialchars(
                        (string) $value,
                        ENT_QUOTES | ENT_SUBSTITUTE,
                        "UTF-8"
                    );
                };

                $safeName = $escape($customerName);
                $safeCurrency = $escape($currency);

                $formattedDeclaredValue = format_currency($totalDeclaredValue, $safeCurrency);
                $formattedDuty = format_currency($totalCustomsDuty, $safeCurrency);

                $emailRows = "";

                foreach ($breakdown as $item) {
                    $safeHsCode = $escape($item["hs_code"]);
                    $safeDescription = $escape($item["description"]);
                    $safeRate = $escape($item["duty_rate"]);

                    $emailRows .= "
                        <tr>
                            <td style='padding:12px;border-bottom:1px solid #e9e2d7;'>
                                <strong>{$safeHsCode}</strong>
                                <br>
                                <span style='font-size:12px;color:#777;'>
                                    {$safeDescription}
                                </span>
                            </td>
                            <td style='padding:12px;border-bottom:1px solid #e9e2d7;text-align:center;'>
                                " . format_currency($item["quantity"], $safeCurrency) . "
                            </td>
                            <td style='padding:12px;border-bottom:1px solid #e9e2d7;text-align:right;'>
                                " . format_currency($item["unit_value"], $safeCurrency) . "
                            </td>
                            <td style='padding:12px;border-bottom:1px solid #e9e2d7;text-align:right;'>
                                " . format_currency($item["customs_value"], $safeCurrency) . "
                            </td>
                            <td style='padding:12px;border-bottom:1px solid #e9e2d7;text-align:center;'>
                                {$safeRate}%
                            </td>
                            <td style='padding:12px;border-bottom:1px solid #e9e2d7;text-align:right;'>
                                <strong>" . format_currency($item["customs_duty"], $safeCurrency) . "</strong>
                            </td>
                        </tr>
                    ";
                }

                $emailContent = "
                    <div style='font-family:Arial,sans-serif;color:#222;line-height:1.6;'>

                        <div style='border-bottom:3px solid #E69B27;padding-bottom:15px;'>
                            <h2 style='color:#222;margin:0;'>
                                Customs Duty Estimate
                            </h2>
                            <p style='margin:5px 0 0;color:#777;font-size:13px;'>
                                Trinu Customs Duty Calculator
                            </p>
                        </div>

                        <p>Hello {$safeName},</p>

                        <p>
                            Your customs duty estimate has been calculated successfully.
                            Below is the breakdown of the goods you submitted.
                        </p>

                        <div style='background:#FFF8EB;padding:20px;border-radius:8px;margin:20px 0;border:1px solid #F0E5D3;'>

                            <p style='margin:0 0 5px;color:#777;font-size:13px;'>
                                Total declared value
                            </p>

                            <h2 style='margin:0 0 18px;color:#222;'>
                                {$formattedDeclaredValue}
                            </h2>

                            <div style='border-top:1px solid #E9DCC8;padding-top:15px;'>
                                <p style='margin:0 0 5px;color:#777;font-size:13px;'>
                                    Total estimated customs duty
                                </p>

                                <h1 style='margin:0;color:#E69B27;font-size:30px;'>
                                    {$formattedDuty}
                                </h1>
                            </div>

                        </div>

                        <h3 style='margin-top:25px;color:#222;'>
                            Item breakdown
                        </h3>

                        <div style='width:100%;overflow-x:auto;'>
                            <table style='width:100%;border-collapse:collapse;font-size:12px;'>
                                <thead>
                                    <tr style='background:#FFF8EB;'>
                                        <th style='padding:12px;text-align:left;'>HS Code / Description</th>
                                        <th style='padding:12px;text-align:center;'>Quantity</th>
                                        <th style='padding:12px;text-align:right;'>Unit Value</th>
                                        <th style='padding:12px;text-align:right;'>Declared Value</th>
                                        <th style='padding:12px;text-align:center;'>Duty Rate</th>
                                        <th style='padding:12px;text-align:right;'>Duty</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {$emailRows}
                                </tbody>
                            </table>
                        </div>

                        <div style='margin-top:25px;padding:15px;background:#FFF8EB;border-left:4px solid #E69B27;'>
                            <strong>Important notice</strong>

                            <p style='margin:8px 0 0;font-size:13px;'>
                                This is an estimate of import duty only.
                                VAT, levies, excise, other statutory charges,
                                customs valuation adjustments and exchange-rate
                                conversion are not included.
                                Final customs assessments may differ.
                            </p>
                        </div>

                        <p style='margin-top:25px;font-size:13px;color:#777;'>
                            Thank you for using Trinu.
                        </p>

                        <div style='border-top:1px solid #e9e2d7;padding-top:15px;margin-top:25px;font-size:11px;color:#999;'>
                            This email was generated automatically by the Trinu Customs Duty Calculator.
                        </div>

                    </div>
                ";

                $emailResult = send_email(
                    $customerEmail,
                    $customerName,
                    "Trinu Customs Duty Estimate",
                    $emailContent
                );

                if ($emailResult === false) {
                    throw new RuntimeException("The email could not be delivered.");
                }

                $emailSent = true;
                $emailMessage = "Customs duty estimate sent to your email address.";

            } catch (Throwable $emailError) {
                $emailSent = false;
                $emailMessage = "The estimate was calculated, but the email could not be sent.";
            }
        }

        $result = [
            "currency" => $currency,
            "total_declared_value" => $totalDeclaredValue,
            "total_customs_duty" => $totalCustomsDuty,
            "estimated_duty" => $totalCustomsDuty,
            "total_duty" => $totalCustomsDuty,
            "items" => $breakdown,
            "email_sent" => $emailSent,
            "email_message" => $emailMessage,
            "message" => "Import duty estimate only. VAT, levies, excise, other statutory charges, customs valuation adjustments and exchange-rate conversion are not included."
        ];

        echo json_encode([
            "error" => false,
            "data" => "Customs duty estimate calculated successfully.",
            "code" => $result
        ]);

    } catch (InvalidArgumentException $error) {
        http_response_code(422);

        echo json_encode([
            "error" => true,
            "data" => $error->getMessage(),
            "code" => null
        ]);

    } catch (Throwable $error) {
        http_response_code(500);

        echo json_encode([
            "error" => true,
            "data" => "Could not calculate the customs duty estimate.",
            "code" => null
        ]);
    }
