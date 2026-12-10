<?php

require_once dirname(__DIR__, 2) . "/include/conn.php";
require_once dirname(__DIR__, 2) . "/include/rate-limit/non-auth.php";

header("Content-Type: application/json; charset=utf-8");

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

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "GET") {
    header("Allow: GET");
    $reply(true, "Method not allowed.", null, 405);
}

$rawCode = $_GET["code"] ?? "";
if (!is_string($rawCode)) {
    $reply(true, "Enter a valid TRÏNŪ gate pass code.", null, 422);
}

$verificationCode = strtoupper(trim($rawCode));
if (
    $verificationCode === "" ||
    strlen($verificationCode) > 80 ||
    !preg_match("/^TRN-GP-[0-9]{4}-[A-F0-9]{12}$/", $verificationCode)
) {
    $reply(true, "Enter a valid TRÏNŪ gate pass code.", null, 422);
}

try {
    $lookup = $conn->prepare("
        SELECT
            gp.pass_code,
            gp.type,
            gp.status AS pass_status,
            gp.issued_at,
            a.appointment_date,
            a.slot_time,
            a.status AS appointment_status,
            CASE WHEN a.appointment_date = CURDATE() THEN 1 ELSE 0 END AS appointment_is_today
        FROM gate_passes gp
        INNER JOIN gate_appointments a
            ON a.id = gp.appointment_id
        WHERE BINARY gp.pass_code = BINARY :pass_code
        LIMIT 1
    ");
    $lookup->execute([":pass_code" => $verificationCode]);
    $pass = $lookup->fetch(PDO::FETCH_ASSOC);

    $outcome = $pass ? "MATCHED" : "NOT_FOUND";
    $eventIdBytes = random_bytes(16);
    $eventIdBytes[6] = chr((ord($eventIdBytes[6]) & 0x0f) | 0x40);
    $eventIdBytes[8] = chr((ord($eventIdBytes[8]) & 0x3f) | 0x80);
    $eventIdHex = bin2hex($eventIdBytes);
    $eventId = substr($eventIdHex, 0, 8) . "-" . substr($eventIdHex, 8, 4) . "-" . substr($eventIdHex, 12, 4) . "-" . substr($eventIdHex, 16, 4) . "-" . substr($eventIdHex, 20);

    $log = $conn->prepare("
        INSERT INTO public_document_verification_events (
            id,
            verification_code_hash,
            outcome
        ) VALUES (
            :id,
            :verification_code_hash,
            :outcome
        )
    ");
    $log->execute([
        ":id" => $eventId,
        ":verification_code_hash" => hash("sha256", $verificationCode),
        ":outcome" => $outcome
    ]);

    if (!$pass) {
        $reply(true, "No matching TRÏNŪ gate pass record was found.", null, 404);
    }

    $passStatus = strtoupper(trim((string) $pass["pass_status"]));
    $appointmentStatus = strtoupper(trim((string) $pass["appointment_status"]));
    $appointmentDate = (string) ($pass["appointment_date"] ?? "");
    $appointmentIsToday = (bool) $pass["appointment_is_today"];

    if ($passStatus !== "ACTIVE") {
        $validityLabel = ucfirst(strtolower($passStatus));
    } elseif ($appointmentDate !== "" && $appointmentDate < date("Y-m-d")) {
        $validityLabel = "Expired";
    } elseif ($appointmentDate !== "" && $appointmentDate > date("Y-m-d")) {
        $validityLabel = "Upcoming";
    } elseif (in_array($appointmentStatus, ["CANCELLED", "MISSED", "COMPLETED"], true)) {
        $validityLabel = ucfirst(strtolower($appointmentStatus));
    } elseif ($appointmentIsToday) {
        $validityLabel = "Active today";
    } else {
        $validityLabel = "Appointment requires review";
    }

    $reply(false, "Gate pass record found.", [
        "reference" => (string) $pass["pass_code"],
        "document_type" => (string) $pass["type"],
        "issued_at" => (string) $pass["issued_at"],
        "issuer" => "TRÏNŪ Bonded Terminal",
        "pass_status" => (string) $pass["pass_status"],
        "appointment_status" => (string) $pass["appointment_status"],
        "appointment_date" => $appointmentDate,
        "slot_time" => (string) $pass["slot_time"],
        "validity_label" => $validityLabel,
        "appointment_is_today" => $appointmentIsToday
    ]);
} catch (Throwable $e) {
    error_log("Public gate pass verification failed: " . $e->getMessage());
    $reply(true, "Verification is temporarily unavailable. Please try again shortly.", null, 503);
}
