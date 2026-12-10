<?php

require_once dirname(__DIR__, 2) . "/include/conn.php";
require_once dirname(__DIR__, 2) . "/include/rate-limit/non-auth.php";

$reply = static function (bool $error, string $message, ?array $code = null, int $status = 200): void {
    http_response_code($status);
    echo json_encode([
        "status" => $status,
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
    $reply(true, "Your enquiry could not be accepted.", null, 422);
}

$read = static function (string $key, int $max, bool $required = false): ?string {
    $raw = $_POST[$key] ?? "";
    if (!is_scalar($raw)) {
        throw new InvalidArgumentException("Review the enquiry details and try again.");
    }
    $value = trim((string)$raw);
    $length = function_exists("mb_strlen") ? mb_strlen($value, "UTF-8") : strlen($value);
    if ($required && $value === "") {
        throw new InvalidArgumentException("Complete all required enquiry details.");
    }
    if ($length > $max) {
        throw new InvalidArgumentException("One of the enquiry fields is too long.");
    }
    return $value === "" ? null : $value;
};

try {
    $name = $read("contact_name", 150, true);
    $company = $read("company_name", 255);
    $email = $read("email", 254, true);
    $phone = $read("phone", 50, true);
    $type = $read("enquiry_type", 100, true);
    $message = $read("message", 10000, true);

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException("Enter a valid email address.");
    }
    if (function_exists("is_valid_phone") && !is_valid_phone($phone)) {
        throw new InvalidArgumentException("Enter a valid contact phone number.");
    }
    $allowedTypes = [
        "General terminal enquiry",
        "Cargo tracking support",
        "Documentation support",
        "Gate coordination",
        "Service quotation",
        "Other"
    ];
    if (!in_array($type, $allowedTypes, true)) {
        throw new InvalidArgumentException("Select a valid enquiry type.");
    }

    $uuid = static function (): string {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        $hex = bin2hex($bytes);
        return substr($hex, 0, 8) . "-" . substr($hex, 8, 4) . "-" . substr($hex, 12, 4) . "-" . substr($hex, 16, 4) . "-" . substr($hex, 20);
    };

    $id = $uuid();
    $reference = "TRN-ENQ-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(3)));
    $stmt = $conn->prepare("INSERT INTO terminal_enquiries (id, reference, contact_name, company_name, email, phone, enquiry_type, message) VALUES (:id, :reference, :contact_name, :company_name, :email, :phone, :enquiry_type, :message)");
    $stmt->execute([
        ":id" => $id,
        ":reference" => $reference,
        ":contact_name" => $name,
        ":company_name" => $company,
        ":email" => $email,
        ":phone" => $phone,
        ":enquiry_type" => $type,
        ":message" => $message
    ]);

    $reply(false, "Your enquiry has been received.", ["reference" => $reference], 201);
} catch (InvalidArgumentException $e) {
    $reply(true, $e->getMessage(), null, 422);
} catch (Throwable $e) {
    error_log("Public enquiry could not be saved: " . $e->getMessage());
    $reply(true, "Your enquiry could not be saved. Please try again later.", null, 500);
}
