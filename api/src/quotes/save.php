<?php

require_once dirname(__DIR__, 2) . "/include/conn.php";
require_once dirname(__DIR__, 2) . "/include/rate-limit/non-auth.php";

$reply = static function (bool $error, string $message, ?array $code = null, int $httpStatus = 200): void {
    http_response_code($httpStatus);
    echo json_encode([
        "status" => $httpStatus,
        "error" => $error,
        "success" => !$error,
        "message" => $message,
        "data" => $error ? $message : true,
        "code" => $code
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    $reply(true, "Method not allowed.", null, 405);
}

if (trim((string)($_POST["website"] ?? "")) !== "") {
    $reply(true, "The quote request could not be accepted.", null, 422);
}

$text = static function (array $source, string $key, int $maxLength, bool $required = false): ?string {
    $rawValue = $source[$key] ?? "";
    if (!is_scalar($rawValue)) {
        throw new InvalidArgumentException("Review the submitted quote details and try again.");
    }
    $value = trim((string)$rawValue);
    $length = function_exists("mb_strlen") ? mb_strlen($value, "UTF-8") : strlen($value);
    if ($required && $value === "") {
        throw new InvalidArgumentException("Complete all required quote details.");
    }
    if ($length > $maxLength) {
        throw new InvalidArgumentException("One of the submitted fields is too long.");
    }
    return $value === "" ? null : $value;
};

$amount = static function ($value, string $label, bool $required = false, float $minimum = 0.0): ?string {
    if ($value !== null && !is_scalar($value)) {
        throw new InvalidArgumentException("Enter a valid " . $label . ".");
    }
    $value = trim((string)($value ?? ""));
    if ($value === "" && !$required) {
        return null;
    }
    if ($value === "" || !is_numeric($value)) {
        throw new InvalidArgumentException("Enter a valid " . $label . ".");
    }
    $number = (float)$value;
    if (!is_finite($number) || $number < $minimum || $number > 99999999999999.99) {
        throw new InvalidArgumentException("Enter a valid " . $label . ".");
    }
    return number_format($number, 4, ".", "");
};

try {
    $company = $text($_POST, "company_name", 255, true);
    $contact = $text($_POST, "contact_person", 255, true);
    $email = $text($_POST, "email", 255, true);
    $phone = $text($_POST, "phone", 50, true);
    $billOfLading = $text($_POST, "bill_of_lading", 150, true);
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException("Enter a valid email address.");
    }

    $vessel = $text($_POST, "vessel_name", 255);
    $voyage = $text($_POST, "voyage_number", 100);
    $origin = $text($_POST, "origin", 255);
    $destination = $text($_POST, "destination", 255);
    $requirements = $text($_POST, "requirements", 10000);
    $arrival = $text($_POST, "expected_arrival", 10);
    if ($arrival !== null) {
        $parsedArrival = DateTime::createFromFormat("!Y-m-d", $arrival);
        if (!$parsedArrival || $parsedArrival->format("Y-m-d") !== $arrival) {
            throw new InvalidArgumentException("Enter a valid expected arrival date.");
        }
    }

    $category = $text($_POST, "cargo_category", 100, true);
    $allowedCategories = ["Containerised", "General", "Agricultural", "Industrial", "Automotive", "Project cargo"];
    if (!in_array($category, $allowedCategories, true)) {
        throw new InvalidArgumentException("Select a valid cargo category.");
    }

    $valuationBasis = strtoupper((string)($_POST["valuation_basis"] ?? "CIF"));
    if (!in_array($valuationBasis, ["CIF", "FOB", "EXW", "OTHER"], true)) {
        throw new InvalidArgumentException("Select a valid valuation basis.");
    }
    $valuationCurrency = strtoupper((string)($_POST["valuation_currency"] ?? "USD"));
    if (!in_array($valuationCurrency, ["NGN", "USD"], true)) {
        throw new InvalidArgumentException("Select NGN or USD for freight and insurance.");
    }
    $freightCost = $amount($_POST["freight_cost"] ?? "0", "freight cost");
    $insuranceCost = $amount($_POST["insurance_cost"] ?? "0", "insurance cost");

    $storageDaysValue = trim((string)($_POST["storage_duration_days"] ?? ""));
    $storageDays = null;
    if ($storageDaysValue !== "") {
        if (!preg_match("/^[0-9]{1,4}$/", $storageDaysValue) || (int)$storageDaysValue < 1 || (int)$storageDaysValue > 3650) {
            throw new InvalidArgumentException("Enter a storage duration between 1 and 3,650 days.");
        }
        $storageDays = (int)$storageDaysValue;
    }

    $services = $_POST["services"] ?? [];
    $allowedServices = [
        "Bonded warehousing",
        "Cargo receiving & handling",
        "Examination coordination",
        "Cargo documentation support"
    ];
    if (!is_array($services)) {
        throw new InvalidArgumentException("Select valid terminal services.");
    }
    $selectedServices = [];
    foreach ($services as $service) {
        if (is_string($service) && in_array(trim($service), $allowedServices, true)) {
            $selectedServices[] = trim($service);
        }
    }
    $services = array_values(array_unique($selectedServices));
    if (!$services) {
        throw new InvalidArgumentException("Select at least one terminal service.");
    }

    $containers = $_POST["containers"] ?? [];
    if (!is_array($containers) || count($containers) < 1 || count($containers) > 30) {
        throw new InvalidArgumentException("Add between 1 and 30 containers to the request.");
    }

    $tariffLookup = $conn->prepare("SELECT hs_code, status, effective_from, effective_to FROM customs_tariffs WHERE id = :id LIMIT 1");
    $preparedContainers = [];
    $seenContainers = [];
    $itemCount = 0;
    foreach (array_values($containers) as $containerIndex => $container) {
        if (!is_array($container)) {
            throw new InvalidArgumentException("Review the container details and try again.");
        }
        $containerNo = $text($container, "container_no", 50, true);
        $containerKey = strtoupper($containerNo);
        if (isset($seenContainers[$containerKey])) {
            throw new InvalidArgumentException("Container numbers must be unique in this request.");
        }
        $seenContainers[$containerKey] = true;

        $items = $container["items"] ?? [];
        if (!is_array($items) || count($items) < 1 || count($items) > 30) {
            throw new InvalidArgumentException("Each container must include between 1 and 30 cargo items.");
        }
        $itemCount += count($items);
        if ($itemCount > 100) {
            throw new InvalidArgumentException("A quote request can include up to 100 cargo items.");
        }

        $preparedItems = [];
        foreach (array_values($items) as $item) {
            if (!is_array($item)) {
                throw new InvalidArgumentException("Review the cargo item details and try again.");
            }
            $tariffId = $text($item, "customs_tariff_id", 64, true);
            $hsCode = $text($item, "hs_code", 50, true);
            $description = $text($item, "item_description", 2000, true);
            $quantity = $amount($item["quantity"] ?? null, "item quantity", true, 0.0001);
            $unit = $text($item, "unit_of_measure", 50, true);
            $unitValue = $amount($item["unit_value"] ?? "0", "item value");
            $currency = strtoupper((string)($item["currency"] ?? "NGN"));
            if (!in_array($currency, ["NGN", "USD"], true)) {
                throw new InvalidArgumentException("Select NGN or USD for each cargo item.");
            }

            $tariffLookup->execute([":id" => $tariffId]);
            $tariff = $tariffLookup->fetch(PDO::FETCH_ASSOC);
            $isEffective = $tariff
                && $tariff["status"] === "ACTIVE"
                && $tariff["effective_from"] <= date("Y-m-d")
                && (!$tariff["effective_to"] || $tariff["effective_to"] >= date("Y-m-d"));
            if (!$isEffective || strtoupper((string)$tariff["hs_code"]) !== strtoupper($hsCode)) {
                throw new InvalidArgumentException("A selected tariff could not be confirmed. Refresh the tariff selection and try again.");
            }

            if ((float)$quantity * (float)($unitValue ?? "0") > 9999999999999999.9999) {
                throw new InvalidArgumentException("A cargo item value exceeds the supported range.");
            }

            $preparedItems[] = [
                "tariff_id" => $tariffId,
                "hs_code" => $hsCode,
                "description" => $description,
                "quantity" => $quantity,
                "unit" => $unit,
                "unit_value" => $unitValue ?? "0.0000",
                "currency" => $currency
            ];
        }

        $packageCount = $amount($container["package_count"] ?? null, "package count");
        $grossWeight = $amount($container["gross_weight"] ?? null, "gross weight");
        if (($packageCount !== null && (float)$packageCount > 999999999999.999)
            || ($grossWeight !== null && (float)$grossWeight > 999999999999.999)) {
            throw new InvalidArgumentException("A container quantity or weight exceeds the supported range.");
        }
        $preparedContainers[] = [
            "container_no" => $containerNo,
            "size" => $text($container, "size", 30),
            "seal_no" => $text($container, "seal_no", 100),
            "package_count" => $packageCount,
            "gross_weight" => $grossWeight,
            "items" => $preparedItems,
            "position" => $containerIndex
        ];
    }

    $quoteId = generateId();
    $quoteReference = "TRN-Q-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(3)));

    $conn->beginTransaction();
    $saveRequest = $conn->prepare("
        INSERT INTO portal_quote_requests (
            id, quote_reference, company_name, contact_person, email, phone,
            bill_of_lading, vessel_name, voyage_number, origin, destination,
            expected_arrival, storage_duration_days, valuation_basis, valuation_currency,
            freight_cost, insurance_cost, cargo_category, requirements, containers_count, status
        ) VALUES (
            :id, :quote_reference, :company_name, :contact_person, :email, :phone,
            :bill_of_lading, :vessel_name, :voyage_number, :origin, :destination,
            :expected_arrival, :storage_duration_days, :valuation_basis, :valuation_currency,
            :freight_cost, :insurance_cost, :cargo_category, :requirements, :containers_count, 'SUBMITTED'
        )
    ");
    $saveRequest->execute([
        ":id" => $quoteId,
        ":quote_reference" => $quoteReference,
        ":company_name" => $company,
        ":contact_person" => $contact,
        ":email" => $email,
        ":phone" => $phone,
        ":bill_of_lading" => $billOfLading,
        ":vessel_name" => $vessel,
        ":voyage_number" => $voyage,
        ":origin" => $origin,
        ":destination" => $destination,
        ":expected_arrival" => $arrival,
        ":storage_duration_days" => $storageDays,
        ":valuation_basis" => $valuationBasis,
        ":valuation_currency" => $valuationCurrency,
        ":freight_cost" => $freightCost,
        ":insurance_cost" => $insuranceCost,
        ":cargo_category" => $category,
        ":requirements" => $requirements,
        ":containers_count" => count($preparedContainers)
    ]);

    $saveContainer = $conn->prepare("
        INSERT INTO portal_quote_containers (
            id, quote_request_id, container_no, container_size, seal_no,
            package_count, gross_weight, position
        ) VALUES (:id, :quote_request_id, :container_no, :container_size, :seal_no, :package_count, :gross_weight, :position)
    ");
    $saveItem = $conn->prepare("
        INSERT INTO portal_quote_items (
            id, container_id, customs_tariff_id, hs_code, item_description,
            quantity, unit_of_measure, unit_value, currency, total_value, position
        ) VALUES (:id, :container_id, :customs_tariff_id, :hs_code, :item_description,
            :quantity, :unit_of_measure, :unit_value, :currency, :total_value, :position)
    ");
    foreach ($preparedContainers as $container) {
        $containerId = generateId();
        $saveContainer->execute([
            ":id" => $containerId,
            ":quote_request_id" => $quoteId,
            ":container_no" => $container["container_no"],
            ":container_size" => $container["size"],
            ":seal_no" => $container["seal_no"],
            ":package_count" => $container["package_count"],
            ":gross_weight" => $container["gross_weight"],
            ":position" => $container["position"]
        ]);
        foreach ($container["items"] as $position => $item) {
            $totalValue = number_format((float)$item["quantity"] * (float)$item["unit_value"], 4, ".", "");
            $saveItem->execute([
                ":id" => generateId(),
                ":container_id" => $containerId,
                ":customs_tariff_id" => $item["tariff_id"],
                ":hs_code" => $item["hs_code"],
                ":item_description" => $item["description"],
                ":quantity" => $item["quantity"],
                ":unit_of_measure" => $item["unit"],
                ":unit_value" => $item["unit_value"],
                ":currency" => $item["currency"],
                ":total_value" => $totalValue,
                ":position" => $position
            ]);
        }
    }

    $saveService = $conn->prepare("INSERT INTO portal_quote_services (id, quote_request_id, service_name) VALUES (:id, :quote_request_id, :service_name)");
    foreach ($services as $service) {
        $saveService->execute([
            ":id" => generateId(),
            ":quote_request_id" => $quoteId,
            ":service_name" => $service
        ]);
    }

    $queueEmail = $conn->prepare("
        INSERT INTO portal_quote_email_queue (
            id, quote_request_id, recipient_email, recipient_name, subject,
            status, attempts, max_attempts, next_attempt_at
        ) VALUES (:id, :quote_request_id, :recipient_email, :recipient_name, :subject, 'PENDING', 0, 5, NOW())
    ");
    $queueEmail->execute([
        ":id" => generateId(),
        ":quote_request_id" => $quoteId,
        ":recipient_email" => $email,
        ":recipient_name" => $contact,
        ":subject" => "We received your TRÏNŪ quote request - " . $quoteReference
    ]);
    $conn->commit();

    $reply(false, "Quote request received.", ["quote_reference" => $quoteReference], 201);
} catch (InvalidArgumentException $e) {
    if ($conn->inTransaction()) {
        $conn->rollBack();
    }
    $reply(true, $e->getMessage(), null, 422);
} catch (Throwable $e) {
    if ($conn->inTransaction()) {
        $conn->rollBack();
    }
    error_log("Quote request submission failed: " . $e->getMessage());
    $reply(true, "We couldn't submit your quote request. Please try again shortly.", null, 500);
}
