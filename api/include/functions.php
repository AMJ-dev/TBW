<?php
    use PHPMailer\PHPMailer\PHPMailer;
    use PHPMailer\PHPMailer\Exception;
    use PHPMailer\PHPMailer\SMTP;
    
    use Twilio\Rest\Client;
    require __DIR__ . "/Twilio/autoload.php";

    function encrypt_pass($pass){
        return password_hash($pass, PASSWORD_ARGON2I);
    } 

    function check_login(){
        if(!isset($_SESSION["id"])) no_permision();
    }
    function invalid_token(){ 
        header($_SERVER['SERVER_PROTOCOL'] . ' 405 Method Not Allowed');
        echo json_encode(["error"=>true, "data"=>"Invalid Token"]);
        die(); 
    }
    function account_suspended() { 
        header($_SERVER['SERVER_PROTOCOL'] . ' 403 Forbidden');
        echo json_encode([
            "error" => true, 
            "code" => "ACCOUNT_SUSPENDED",
            "data" => "Account Suspended"
        ]);
        die(); 
    }
    function is_valid_phone(string $phone): bool {
        $cleaned = preg_replace('/[^\d+]/', '', $phone);
        return (bool) preg_match('/^(?:\+234|234|0)[789]\d{9}$|^\+?[1-9]\d{1,14}$/', $cleaned);
    }
    function no_permision(){ 
        header($_SERVER['SERVER_PROTOCOL'] . ' 403 Forbidden');
        echo json_encode(["error"=>true, "data"=>"You don't have enough permission to access this Resources"]);
        die(); 
    }
    function humandate($timestamp){
        return date("F jS, Y", strtotime($timestamp));
    }
    function humandatetime($timestamp){
        return date("F jS, Y h:i A", strtotime($timestamp));
    }
    function rm_special_char($char){
        return preg_replace("/[^a-zA-Z0-9\.]/", "1", $char);
    }
    function generate_ref($type="SHP"){
        return "TRN-".$type."-".date("Y")."-".strtoupper(bin2hex(random_bytes(6)));
    }
    function credit_repayment_due_date(?string $approvedAt, int $duration, string $unit): ?string {
        if (!$approvedAt || $duration < 1) return null;

        try {
            $timezone = new DateTimeZone("Africa/Lagos");
            $base = new DateTimeImmutable($approvedAt, $timezone);
        } catch (Throwable $e) {
            return null;
        }

        $unit = strtoupper(trim($unit));
        if ($unit === "DAYS") {
            return $base->modify("+" . $duration . " days")->format("Y-m-d");
        }

        $baseDay = (int) $base->format("j");
        $wasMonthEnd = $baseDay === (int) $base->format("t");
        if ($unit === "MONTHS") {
            $target = $base->modify("first day of this month")->modify("+" . $duration . " months");
        } elseif ($unit === "YEARS") {
            $target = $base->modify("first day of this month")->modify("+" . $duration . " years");
        } else {
            return null;
        }

        $targetDay = $wasMonthEnd ? (int) $target->format("t") : min($baseDay, (int) $target->format("t"));
        return $target->setDate((int) $target->format("Y"), (int) $target->format("n"), $targetDay)->format("Y-m-d");
    }
    function credit_application_days_overdue(array $application): int {
        if (strtoupper((string) ($application["status"] ?? "")) !== "APPROVED") return 0;
        $balance = (float) ($application["requested_limit"] ?? 0) - (float) ($application["paid_amount"] ?? 0);
        if ($balance <= 0.005 || empty($application["repayment_due_at"])) return 0;

        try {
            $timezone = new DateTimeZone("Africa/Lagos");
            $dueDate = new DateTimeImmutable((string) $application["repayment_due_at"], $timezone);
            $lastGraceDate = $dueDate->modify("+" . max(0, (int) ($application["grace_period_days"] ?? 0)) . " days");
            $today = new DateTimeImmutable("today", $timezone);
            if ($today <= $lastGraceDate) return 0;
            return (int) $lastGraceDate->diff($today)->days;
        } catch (Throwable $e) {
            return 0;
        }
    }
    function credit_application_is_overdue(array $application): bool {
        return credit_application_days_overdue($application) > 0;
    }
    function format_currency($amount, $currency_sign = "USD") {
        $symbols = ["USD" => "$", "NGN" => "₦"];
        $symbol = $symbols[strtoupper($currency_sign)] ?? $currency_sign;
        $formatted = number_format((float) $amount, 2, ".", ",");
        $formatted = rtrim(rtrim($formatted, "0"), ".");
        return $symbol . $formatted;
    }
    function clean_type($name){
        $clean = preg_replace('/[^a-zA-Z0-9\s]/', '', $name);
        $words = array_filter(explode(' ', $clean));
        return implode('', array_map(fn($w) => strtoupper($w[0]), $words));
    }
    function gen_filename($filename){
        $file_name = rm_special_char($filename);
        $bytes = bin2hex(openssl_random_pseudo_bytes(5));
        $name = $bytes . date("Y_m_d_h_i_s") . substr($file_name, -8);
        return "uploads/$name";
    } 
    function upload_files($file, $accepted){
        $error=true;
        $target_path = gen_filename($file["name"]); 
        if (!in_array($file["type"], $accepted)) $data = "Invalid file format";
        elseif (move_uploaded_file($file["tmp_name"], dirname(__DIR__, 1)."/".$target_path)) {
            $data = $target_path;
            $error=false;
        } else $data="Invalid file";
        return ["error"=>$error, "data"=>$data];
    } 
    function upload_multiple_files($file, $i, $accepted){ 
        $error=true;
        $target_path = gen_filename($file["name"][$i]); 
        if (!in_array($file["type"][$i], $accepted)) $data = "Invalid file format";
        elseif (move_uploaded_file($file["tmp_name"][$i], dirname(__DIR__, 1)."/".$target_path)) {
            $data = $target_path;
            $error=false;
        } else $data="Invalid file";
        return ["error"=>$error, "data"=>$data];
    }    
    function send_sms(string $to, string $body): array {
        global $sms_api_token, $sms_sender;
        $url = "https://www.bulksmsnigeria.com/api/v2/sms";
        
        $payload = [
            "from" => $sms_sender,
            "to" => $to,
            "body" => $body,
            "gateway" => "direct-corporate"
        ];
 
        $ch = curl_init($url);
        
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
        curl_setopt($ch, CURLOPT_HTTPHEADER, [
            "Authorization: Bearer " . $sms_api_token,
            "Content-Type: application/json",
            "Accept: application/json"
        ]);

        $response = curl_exec($ch);
        $statusCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $error = curl_error($ch);
        
        // curl_close($ch);

        if ($error) {
            return [
                "success" => false,
                "status_code" => $statusCode,
                "response" => "cURL Error: " . $error
            ];
        }

        return [
            "success" => ($statusCode >= 200 && $statusCode < 300),
            "status_code" => $statusCode,
            "response" => json_decode($response, true) ?? $response
        ];
    }
    function send_email($to, $name, $subject, $message, $reply_to="", $reply_name="", $attachment=[]){
        global $baseURL, $AppName, $sender_email, $comp_logo, $email_host, $email_port, $email_user, $email_password;  

        $template = file_get_contents(__DIR__."/email/index.tpl");
        $template = str_replace("<!-- #{AppName} -->", $AppName, $template);
        $template = str_replace("<!-- #{comp_logo} -->", $comp_logo, $template);
        $template = str_replace("<!-- #{baseURL} -->", $baseURL, $template);
        $template = str_replace("<!-- #{message} -->", $message, $template);
        $template = str_replace("<!-- #{email_user} -->", $email_user, $template);
        $template = str_replace("<!-- #{date_year} -->", date("Y"), $template);
       
        try {
            $mail = new PHPMailer(true);

            $mail->isSMTP();
            $mail->Mailer = "smtp";
            $mail->SMTPAuth = true;
            $mail->SMTPKeepAlive = true;
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
            $mail->CharSet = "UTF-8";
            $mail->Encoding = "base64";

            $mail->Host = $email_host;
            $mail->Port = $email_port;
            $mail->Username = $email_user;
            $mail->Password = $email_password;

            $mail->Sender = $sender_email;
            $mail->From = $sender_email;
            $mail->FromName = $AppName;

            $mail->Subject = $subject;
            $mail->Body = $template;

            $mail->isHTML(true);

            $mail->addAddress($to, $name);

            if (!empty($reply_to)) $mail->addReplyTo($reply_to, $reply_name);
            else $mail->addReplyTo($sender_email, $AppName);

            if (is_array($attachment) && isset($attachment['path']) && file_exists($attachment['path'])) {
                $attachment_name = $attachment['name'] ?? basename($attachment['path']);
                $mail->addAttachment($attachment['path'], $attachment_name);
            }

            $smtp_debug = [];

            $mail->SMTPDebug = 2;

            $mail->Debugoutput = function ($str, $level) use (&$smtp_debug) {
                $smtp_debug[] = [
                    "level" => $level,
                    "message" => trim($str)
                ];
            };

            $is_send = $mail->send();

            $mail->clearAddresses();
            $mail->clearAttachments();
            $mail->clearAllRecipients();
            $mail->clearCustomHeaders();

            return $is_send;

        } catch (Exception $e) {
            echo "Message could not be sent. Mailer Error: {$mail->ErrorInfo}";
        }
    }
    function update_integration_setting(string $encryptionKey): bool {
        global $conn,$redis;
 
        $q = $conn->prepare("
            SELECT
                a.adapter_key,
                c.field_key,
                c.encrypted_value
            FROM integration_credentials c
            INNER JOIN integration_adapters a ON a.id = c.integration_id
            WHERE a.adapter_key IN ('email_provider', 'sms_provider')
        ");
        $q->execute();

        $settings = [];

        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $encryptedValue = base64_decode((string) $row['encrypted_value'], true);
            if ($encryptedValue === false || strlen($encryptedValue) < 29) continue;

            $iv = substr($encryptedValue, 0, 12);
            $tag = substr($encryptedValue, 12, 16);
            $ciphertext = substr($encryptedValue, 28);

            $value = openssl_decrypt($ciphertext, 'aes-256-gcm', $encryptionKey, OPENSSL_RAW_DATA, $iv, $tag);

            if ($value === false) continue;
            $settings[(string) $row['adapter_key']][(string) $row['field_key']] = $value;
        }

        try {
            if ($redis === null) return false;
            $redis->setex('trinu:integration_settings:v1', 300, json_encode($settings, JSON_THROW_ON_ERROR));
            return true;
        } catch (Throwable $e) {
            return false;
        }
    }
    function generateId(){
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        $hex = bin2hex($bytes);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split($hex, 4));
    }
    function delete_file($file){
        if(!empty($file)){
            $file_location=dirname(__DIR__, 1)."/".$file;
            try {
                if (file_exists($file_location)) unlink($file_location);
            } catch (\Throwable $th) {
                //throw $th;
            }
        }
    }   
    function rand_id(){
        return rand(3000, 4500000);
    } 
    function gen_link_code(){
        return bin2hex(openssl_random_pseudo_bytes(200));
    }
    function gen_token(){
        $keyLength = rand(55, 155);
        $iterations = rand(2000, 10000);
        $data=generate_uuid()."-".uniqid();
        $generated_key=openssl_pbkdf2($data, gen_random_strings(), $keyLength, $iterations, "sha256");
        return base64_encode($generated_key);
    }
    function generate_uuid($uid="%04x%04x%04x-%04x%04x-%04x%04x-%04x%04x-%04x%04x%04x") {
        return sprintf($uid,
            mt_rand( 0, 0xffff ), mt_rand( 0, 0xffff ), mt_rand( 0, 0xff4B ),
            mt_rand( 0, 0xffff ), mt_rand( 0, 0xff4B ), mt_rand( 0, 0xff4B ),
            mt_rand( 0, 0x0C2f ) | 0x4000, mt_rand( 0, 0x3fff ) | 0x8000,
            mt_rand( 0, 0xff4B ), mt_rand( 0, 0x2Aff ), mt_rand( 0, 0xffD3 ), mt_rand( 0, 0xff4B )
        );   
    }
    function gen_random_strings(){
        return bin2hex(openssl_random_pseudo_bytes(rand(15, 80)));
    } 
    function gen_password(){
        return bin2hex(openssl_random_pseudo_bytes(8));
    }
    function get_user($user_id, $sel="*"){
        global $conn;
        $user = "";
        $get_user = $conn->prepare("SELECT $sel FROM users WHERE id=:id");
        $get_user->execute([":id"=>$user_id]);
        if($get_user->rowCount()>0){
            $user = $get_user->fetch(PDO::FETCH_OBJ);
            if(!isset($user->middle_name) || empty($user->middle_name)) $user->middle_name="";
            unset($user->passord);
            $get_org = $conn->prepare("SELECT * FROM organisations WHERE id=:organisation_id");
            $get_org->execute([":organisation_id"=>$user->organisation_id]);
            if($get_org->rowCount()>0) {
                $organisation = $get_org->fetch(PDO::FETCH_OBJ);
                unset($organisation->verified_by);
                unset($organisation->verified_at);
                unset($organisation->rejection_reason);
                unset($organisation->created_at);
                unset($organisation->updated_at);
                $user->organisation = $organisation;
            }
        }
        return $user;
    }
    function hide_email($email){
        $em   = explode("@", strtolower($email));
        $name = implode('@', array_slice($em, 0, count($em) - 1));
        if(strlen($name)==1) return   '*'.'@'.end($em);
        $len  = floor(strlen($name)/2);
        return substr($name,0, $len) . str_repeat('*', $len) . "@" . end($em);
    }
    function hide_phone(string $phone): string {
        $cleaned = preg_replace('/[^\d+]/', '', $phone);
        $len = strlen($cleaned);
        if ($len <= 4) return str_repeat('*', $len);
        $visible_tail = substr($cleaned, -3);
        $masked_part = str_repeat('*', $len - 3);
        
        return $masked_part . $visible_tail;
    }
    function getUserIP(): string {
        $keys = ['HTTP_CF_CONNECTING_IP','HTTP_X_REAL_IP','HTTP_X_FORWARDED_FOR','HTTP_X_FORWARDED','HTTP_FORWARDED_FOR','HTTP_FORWARDED','HTTP_CLIENT_IP','REMOTE_ADDR'];
        foreach ($keys as $key) {
            if (!empty($_SERVER[$key])) {
                $ip = trim(explode(',', $_SERVER[$key])[0]);
                if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return $ip;
            }
        }
        return '0.0.0.0'; 
    }
    function save_activity_log($action, $entity, $entity_name, $user_email){
        global $conn;
        $stmt = $conn->prepare("INSERT INTO activity_logs (action, entity, entity_name, user_email) VALUES (:action, :entity, :entity_name, :user_email)");
        $stmt->bindValue(':action', $action);
        $stmt->bindValue(':entity', $entity);
        $stmt->bindValue(':entity_name', $entity_name);
        $stmt->bindValue(':user_email', $user_email);
        $stmt->execute();
    }
    function verify_flutterwave($tx_ref, $transaction_id, $amount) {
        global $conn;
        $tx_ref = trim((string) $tx_ref);
        $transaction_id = trim((string) $transaction_id);
        if (!($conn instanceof PDO) || !function_exists("finance_integration_credentials")) {
            return ["status" => false, "message" => "Flutterwave payment credentials are not configured."];
        }
        $integration = finance_integration_credentials("payment_gateway");
        $private_key = trim((string) ($integration["credentials"]["private_key"] ?? ""));
        $expectedAmount = (int) round((float) $amount * 100);

        if ($tx_ref === "" || !preg_match('/^[0-9]{1,30}$/', $transaction_id) || $expectedAmount <= 0 || $private_key === "") {
            return ["status" => false, "message" => "Flutterwave payment details are incomplete."];
        }
        if (!function_exists("curl_init")) {
            return ["status" => false, "message" => "The server does not have cURL enabled for Flutterwave payments."];
        }

        $curl = curl_init("https://api.flutterwave.com/v3/transactions/" . rawurlencode($transaction_id) . "/verify");
        if ($curl === false) return ["status" => false, "message" => "Could not initialize Flutterwave verification."];
        curl_setopt_array($curl, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_HTTPHEADER => [
                "Accept: application/json",
                "Authorization: Bearer " . $private_key
            ]
        ]);

        $response = curl_exec($curl);
        $httpCode = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
        $curlError = curl_error($curl);
        curl_close($curl);

        if (!is_string($response) || $response === "" || $curlError !== "") {
            return ["status" => false, "message" => "Could not reach Flutterwave to verify this payment."];
        }
        if ($httpCode !== 200) return ["status" => false, "message" => "Flutterwave verification returned HTTP " . $httpCode . "."];

        $payload = json_decode($response, true);
        $data = is_array($payload) ? ($payload["data"] ?? null) : null;
        if (!is_array($data) || ($payload["status"] ?? "") !== "success") {
            return ["status" => false, "message" => is_array($payload) ? (string) ($payload["message"] ?? "Transaction verification failed.") : "Transaction verification failed."];
        }

        $verifiedReference = (string) ($data["tx_ref"] ?? "");
        $verifiedId = (string) ($data["id"] ?? "");
        $verifiedStatus = strtolower((string) ($data["status"] ?? ""));
        $verifiedCurrency = strtoupper((string) ($data["currency"] ?? ""));
        $verifiedAmount = (int) round((float) ($data["amount"] ?? 0) * 100);
        if (!hash_equals($tx_ref, $verifiedReference)
            || !hash_equals($transaction_id, $verifiedId)
            || $verifiedStatus !== "successful"
            || $verifiedCurrency !== "NGN"
            || $verifiedAmount !== $expectedAmount) {
            return ["status" => false, "message" => "Flutterwave could not verify this payment against its reference, amount, currency, and status."];
        }

        return [
            "status" => true,
            "amount" => (float) ($data["amount"] ?? 0),
            "email" => (string) ($data["customer"]["email"] ?? ""),
            "reference" => $verifiedReference,
            "transaction_id" => $verifiedId,
            "data" => $data
        ];
    }

function finance_reply(bool $error, string $message, $code = null, int $status = 200): void{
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
}

function finance_abort(string $message, int $status = 422): void{
	global $conn;
	if ($conn instanceof PDO && $conn->inTransaction()) $conn->rollBack();
	finance_reply(true, $message, null, $status);
}

function finance_require_system_user(): void{
	global $my_details;
	if (($my_details->account_type ?? "") !== "system") {
        finance_reply(true, "A terminal finance account is required for this action.", null, 403);
    }
}

function finance_uuid(): string{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . "-" . substr($hex, 8, 4) . "-" . substr($hex, 12, 4) . "-" . substr($hex, 16, 4) . "-" . substr($hex, 20);
}

function finance_audit(PDO $conn, string $actorId, string $action, string $entityType, string $entityId, string $reference, array $old, array $new): void{
    $stmt = $conn->prepare("INSERT INTO activity_logs (id, actor_id, category, action, entity_type, entity_id, entity_reference, description, old_values, new_values, ip_address, user_agent) VALUES (:id, :actor, 'FINANCE', :action, :entity_type, :entity_id, :reference, :description, :old_values, :new_values, :ip, :agent)");
    $stmt->execute([
        ":id" => finance_uuid(),
        ":actor" => $actorId,
        ":action" => $action,
        ":entity_type" => $entityType,
        ":entity_id" => $entityId,
        ":reference" => $reference,
        ":description" => "Finance record updated.",
        ":old_values" => json_encode($old, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ":new_values" => json_encode($new, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ":ip" => $_SERVER["REMOTE_ADDR"] ?? null,
        ":agent" => substr((string)($_SERVER["HTTP_USER_AGENT"] ?? ""), 0, 500)
    ]);
}

function finance_require_system_admin(): void{
    global $my_details;
    if (($my_details->account_type ?? "") !== "system" || !(bool)($my_details->is_system_admin ?? false)) {
        finance_reply(true, "System administrator access is required.", null, 403);
    }
}

function finance_integration_credentials(string $adapterKey): array{
    global $INTEGRATION_ENCRYPTION_KEY, $conn;
    $adapterQuery = $conn->prepare("SELECT id, enabled FROM integration_adapters WHERE adapter_key = :adapter_key LIMIT 1");
    $adapterQuery->execute([":adapter_key" => $adapterKey]);
    $adapter = $adapterQuery->fetch(PDO::FETCH_ASSOC);
    if (!$adapter) return ["enabled" => false, "credentials" => []];

    $configuredKey = is_string($INTEGRATION_ENCRYPTION_KEY ?? null) ? $INTEGRATION_ENCRYPTION_KEY : "";
    $decodedKey = base64_decode($configuredKey, true);
    $key = $decodedKey !== false && strlen($decodedKey) === 32 ? $decodedKey : $configuredKey;
    if (strlen($key) !== 32) throw new RuntimeException("Integration encryption key is missing or invalid.");

    $query = $conn->prepare("SELECT field_key, encrypted_value FROM integration_credentials WHERE integration_id = :id");
    $query->execute([":id" => $adapter["id"]]);
    $credentials = [];
    foreach ($query->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $blob = base64_decode((string) $row["encrypted_value"], true);
        if ($blob === false || strlen($blob) < 29) continue;
        $value = openssl_decrypt(substr($blob, 28), "aes-256-gcm", $key, OPENSSL_RAW_DATA, substr($blob, 0, 12), substr($blob, 12, 16));
        if ($value !== false) $credentials[(string) $row["field_key"]] = $value;
    }
    return ["enabled" => (bool) $adapter["enabled"], "credentials" => $credentials];
}

function finance_bank_accounts(PDO $conn): array
{
    $config = finance_integration_credentials("bank_reconciliation");
    $accounts = json_decode((string) ($config["credentials"]["bank_accounts"] ?? "[]"), true);
    if (!is_array($accounts) || !array_is_list($accounts)) return [];
    $normalised = [];
    foreach ($accounts as $account) {
        if (!is_array($account)) continue;
        $country = strtoupper(trim((string) ($account["country"] ?? "NG")));
        if ($country === "NIGERIA") $country = "NG";
        $currency = strtoupper(trim((string) ($account["currency"] ?? "")));
        if ($country !== "NG" || ($currency !== "" && $currency !== "NGN")) continue;
        $bankName = trim((string) ($account["bank_name"] ?? $account["bankName"] ?? ""));
        $accountName = trim((string) ($account["account_name"] ?? $account["accountName"] ?? ""));
        $accountNumber = trim((string) ($account["account_number"] ?? $account["accountNumber"] ?? ""));
        if ($bankName === "" || $accountName === "" || $accountNumber === "") continue;
        $normalised[] = [
            "id" => (string) ($account["id"] ?? finance_uuid()),
            "country" => $country,
            "bank_name" => $bankName,
            "account_name" => $accountName,
            "account_number" => $accountNumber,
            "currency" => "NGN",
            "bank_code" => (string) ($account["bank_code"] ?? $account["bankCode"] ?? ""),
            "routing_number" => (string) ($account["routing_number"] ?? $account["routingNumber"] ?? ""),
            "swift_code" => (string) ($account["swift_code"] ?? $account["swiftCode"] ?? ""),
            "branch_name" => (string) ($account["branch_name"] ?? $account["branchName"] ?? ""),
            "branch_address" => (string) ($account["branch_address"] ?? $account["branchAddress"] ?? ""),
            "bank_address" => (string) ($account["bank_address"] ?? $account["bankAddress"] ?? ""),
            "account_type" => (string) ($account["account_type"] ?? $account["accountType"] ?? ""),
            "intermediary_bank" => (string) ($account["intermediary_bank"] ?? $account["intermediary_bank_name"] ?? $account["intermediaryBank"] ?? $account["intermediaryBankName"] ?? ""),
            "intermediary_swift_code" => (string) ($account["intermediary_swift_code"] ?? $account["intermediarySwiftCode"] ?? ""),
            "intermediary_bank_address" => (string) ($account["intermediary_bank_address"] ?? $account["intermediaryBankAddress"] ?? "")
        ];
    }
    return $normalised;
}

function finance_expire_stale_flutterwave_payments(PDO $conn): void
{
    $expire = $conn->prepare("UPDATE finance_payments SET status = 'FAILED' WHERE method = 'CARD' AND status = 'PENDING' AND created_at <= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE)");
    $expire->execute();
}

function finance_store_payment_proof(array $file): string
{
    if (!isset($file["error"]) || (int) $file["error"] !== UPLOAD_ERR_OK || !is_uploaded_file((string) ($file["tmp_name"] ?? ""))) {
        throw new InvalidArgumentException("Upload a proof of payment before submitting the bank transfer.");
    }
    $size = (int) ($file["size"] ?? 0);
    if ($size < 1 || $size > 10 * 1024 * 1024) throw new InvalidArgumentException("Payment proof must be no larger than 10 MB.");
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file((string) $file["tmp_name"]);
    $extensions = ["application/pdf" => "pdf", "image/jpeg" => "jpg", "image/png" => "png", "image/webp" => "webp"];
    if (!isset($extensions[$mime])) throw new InvalidArgumentException("Payment proof must be a PDF, JPEG, PNG, or WebP file.");
    $folder = dirname(__DIR__, 1) . "/uploads/payment-proofs";
    if (!is_dir($folder) && !mkdir($folder, 0750, true) && !is_dir($folder)) throw new RuntimeException("Could not create private payment proof storage.");
    $name = bin2hex(random_bytes(24)) . "." . $extensions[$mime];
    if (!move_uploaded_file((string) $file["tmp_name"], $folder . "/" . $name)) throw new RuntimeException("Could not store the payment proof.");
    return "payment-proofs/" . $name;
}

function finance_apply_storage_invoice_payment(PDO $conn, string $invoiceId, float $amount, string $paymentReference, string $actorId, string $note): void
{
    $items = $conn->prepare("SELECT storage_charge_id FROM finance_invoice_items WHERE invoice_id = :invoice_id AND storage_charge_id IS NOT NULL ORDER BY created_at, id FOR UPDATE");
    $items->execute([":invoice_id" => $invoiceId]);
    $chargeIds = $items->fetchAll(PDO::FETCH_COLUMN);
    if (!$chargeIds) return;

    $remaining = round($amount, 2);
    $chargeQuery = $conn->prepare("SELECT id, currency_code, amount_outstanding FROM storage_container_daily_charges WHERE id = :id FOR UPDATE");
    $allocationInsert = $conn->prepare("INSERT INTO storage_charge_allocations (id, daily_charge_id, amount, currency_code, payment_reference, allocation_note, allocated_at, created_by) VALUES (:id, :daily_charge_id, :amount, :currency_code, :payment_reference, :allocation_note, CURRENT_TIMESTAMP, :created_by)");
    $chargeUpdate = $conn->prepare("UPDATE storage_container_daily_charges SET amount_paid = amount_paid + :amount_paid, amount_outstanding = :new_outstanding, payment_status = :payment_status, paid_at = CASE WHEN :mark_paid = 1 THEN COALESCE(paid_at, CURRENT_TIMESTAMP) ELSE paid_at END WHERE id = :id");

    foreach ($chargeIds as $chargeId) {
        if ($remaining <= 0.00001) break;
        $chargeQuery->execute([":id" => $chargeId]);
        $charge = $chargeQuery->fetch(PDO::FETCH_ASSOC);
        if (!$charge) continue;
        $allocation = min($remaining, (float) $charge["amount_outstanding"]);
        if ($allocation <= 0.00001) continue;
        $allocationAmount = number_format($allocation, 2, ".", "");
        $newOutstanding = max(0, round((float) $charge["amount_outstanding"] - $allocation, 2));
        $allocationInsert->execute([
            ":id" => finance_uuid(),
            ":daily_charge_id" => $chargeId,
            ":amount" => $allocationAmount,
            ":currency_code" => (string) $charge["currency_code"],
            ":payment_reference" => $paymentReference,
            ":allocation_note" => mb_substr($note, 0, 500),
            ":created_by" => $actorId
        ]);
        $chargeUpdate->execute([
            ":amount_paid" => $allocationAmount,
            ":new_outstanding" => number_format($newOutstanding, 2, ".", ""),
            ":payment_status" => $newOutstanding <= 0.00001 ? "PAID" : "PARTIALLY_PAID",
            ":mark_paid" => $newOutstanding <= 0.00001 ? 1 : 0,
            ":id" => $chargeId
        ]);
        $remaining = round($remaining - $allocation, 2);
    }
    if ($remaining > 0.01) throw new RuntimeException("The overstay invoice could not be fully allocated to its storage charges.");
}
