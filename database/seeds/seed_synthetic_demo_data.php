<?php
/**
 * Refreshes the local tbw shipment examples and configures the NGN collection
 * account supplied by the user. Never run this against a live environment.
 */
$_SERVER["REQUEST_METHOD"] = $_SERVER["REQUEST_METHOD"] ?? "CLI";
require_once dirname(__DIR__, 2) . "/api/include/conn.php";

if (($db_name ?? "") !== "tbw" || !in_array(strtolower(trim((string) ($db_host ?? ""))), ["localhost", "127.0.0.1", "::1"], true)) {
    throw new RuntimeException("This demo seeder only runs against the local tbw database.");
}
$bankAccountsOnly = in_array("--banks-only", $argv ?? [], true);

date_default_timezone_set("Africa/Lagos");
$conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

function demo_uuid(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . "-" . substr($hex, 8, 4) . "-" . substr($hex, 12, 4) . "-" . substr($hex, 16, 4) . "-" . substr($hex, 20);
}

function demo_container_check_digit(string $base): string
{
    $letterValues = ["A" => 10, "B" => 12, "C" => 13, "D" => 14, "E" => 15, "F" => 16, "G" => 17, "H" => 18, "I" => 19, "J" => 20, "K" => 21, "L" => 23, "M" => 24, "N" => 25, "O" => 26, "P" => 27, "Q" => 28, "R" => 29, "S" => 30, "T" => 31, "U" => 32, "V" => 34, "W" => 35, "X" => 36, "Y" => 37, "Z" => 38];
    $sum = 0;
    foreach (str_split($base) as $index => $character) {
        $value = ctype_alpha($character) ? ($letterValues[$character] ?? 0) : (int) $character;
        $sum += $value * (2 ** $index);
    }
    $digit = $sum % 11;
    return (string) ($digit === 10 ? 0 : $digit);
}

function demo_encrypt(string $value, string $key): string
{
    $iv = random_bytes(12);
    $tag = "";
    $ciphertext = openssl_encrypt($value, "aes-256-gcm", $key, OPENSSL_RAW_DATA, $iv, $tag);
    if ($ciphertext === false || strlen($tag) !== 16) throw new RuntimeException("Could not encrypt the demo bank accounts.");
    return base64_encode($iv . $tag . $ciphertext);
}

function demo_backup_database(string $host, string $database, string $username, string $password): string
{
    $dumpBinary = "C:/xampp/mysql/bin/mysqldump.exe";
    if (!is_file($dumpBinary)) throw new RuntimeException("Local mysqldump was not found; no demo data was changed.");
    $backupDirectory = dirname(__DIR__) . "/backups";
    if (!is_dir($backupDirectory) && !mkdir($backupDirectory, 0775, true) && !is_dir($backupDirectory)) {
        throw new RuntimeException("Could not create the local database backup folder.");
    }
    $backupPath = $backupDirectory . "/tbw_" . date("Ymd_His") . "_pre_synthetic_demo.sql";
    $command = [
        $dumpBinary,
        "--host=" . $host,
        "--user=" . $username,
        "--single-transaction",
        "--routines",
        "--triggers",
        "--events",
        "--hex-blob",
        "--default-character-set=utf8mb4",
        $database
    ];
    $environment = getenv();
    if (!is_array($environment)) $environment = [];
    $environment["MYSQL_PWD"] = $password;
    $process = proc_open($command, [0 => ["pipe", "r"], 1 => ["file", $backupPath, "wb"], 2 => ["pipe", "w"]], $pipes, dirname(__DIR__, 2), $environment);
    if (!is_resource($process)) throw new RuntimeException("Could not start local mysqldump; no demo data was changed.");
    fclose($pipes[0]);
    $errorOutput = stream_get_contents($pipes[2]);
    fclose($pipes[2]);
    $exitCode = proc_close($process);
    if ($exitCode !== 0 || !is_file($backupPath) || filesize($backupPath) < 1000) {
        if (is_file($backupPath)) unlink($backupPath);
        throw new RuntimeException("Local database backup failed: " . trim((string) $errorOutput));
    }
    return basename($backupPath);
}

$bankAccounts = [
    ["id" => "8db3bb85-de58-4e42-8567-0cf76b4368fa", "country" => "NG", "bank_name" => "Zenith Bank", "account_name" => "Trinu PLC", "account_number" => "7437364622", "currency" => "NGN", "bank_code" => "3764634", "swift_code" => "ABNG", "branch_name" => "Kano", "branch_address" => "Kano", "routing_number" => "", "account_type" => "", "bank_address" => "", "intermediary_bank" => "", "intermediary_swift_code" => "", "intermediary_bank_address" => ""]
];

$specs = [
    ["ref" => "TRN-SHP-2026-DEMO-0001", "status" => "CHARGES_PENDING", "document_status" => "VERIFIED", "created_at" => "2026-11-02 09:20:00", "eta" => "2026-11-20 14:00:00", "gate_in" => "2026-11-20 08:25:00", "received_at" => "2026-11-20 11:40:00", "stored_at" => "2026-11-20 15:00:00", "origin_country" => "China", "origin_port" => "Shanghai Demo Port", "vessel" => "Meridian Dawn (DEMO)", "line" => "Demo Meridian Shipping", "voyage" => "DM026W", "category" => "Electrical goods", "cargo" => "Packaged LED lighting assemblies, wiring accessories, and warehouse-safe control panels", "package_type" => "Cartons on pallets", "declared_value" => 28400.00, "freight" => 2850.00, "insurance" => 284.00, "weights" => [10340, 8970]],
    ["ref" => "TRN-SHP-2026-DEMO-0002", "status" => "IN_TRANSIT", "document_status" => "VERIFIED", "created_at" => "2026-11-06 10:10:00", "eta" => "2026-12-18 07:30:00", "gate_in" => null, "received_at" => null, "stored_at" => null, "origin_country" => "United Arab Emirates", "origin_port" => "Jebel Ali Demo Port", "vessel" => "Atlantic Horizon (DEMO)", "line" => "Demo Atlantic Carriers", "voyage" => "DA118E", "category" => "Automotive parts", "cargo" => "Automotive replacement filters, brake components, and service kits in export cartons", "package_type" => "Cartons", "declared_value" => 46200.00, "freight" => 3400.00, "insurance" => 462.00, "weights" => [11200, 9350]],
    ["ref" => "TRN-SHP-2026-DEMO-0003", "status" => "CHARGES_PENDING", "document_status" => "VERIFIED", "created_at" => "2026-11-10 11:45:00", "eta" => "2026-12-02 06:00:00", "gate_in" => "2026-12-02 08:10:00", "received_at" => "2026-12-03 09:35:00", "stored_at" => "2026-12-03 13:20:00", "origin_country" => "Germany", "origin_port" => "Hamburg Demo Port", "vessel" => "Northern Quay (DEMO)", "line" => "Demo Continental Line", "voyage" => "DC221N", "category" => "Sanitary ware", "cargo" => "Ceramic washbasins, tap fittings, and commercial bathroom fixtures packed for bonded storage", "package_type" => "Crates and pallets", "declared_value" => 35600.00, "freight" => 3120.00, "insurance" => 356.00, "weights" => [12500, 10800]],
    ["ref" => "TRN-SHP-2026-DEMO-0004", "status" => "EXPECTED", "document_status" => "VERIFIED", "created_at" => "2026-11-15 08:30:00", "eta" => "2026-12-16 12:00:00", "gate_in" => null, "received_at" => null, "stored_at" => null, "origin_country" => "India", "origin_port" => "Nhava Sheva Demo Port", "vessel" => "Cobalt Passage (DEMO)", "line" => "Demo Ocean Logistics", "voyage" => "DO416C", "category" => "Food packaging", "cargo" => "Food-grade polymer packaging film and sealed packaging rolls for commercial distribution", "package_type" => "Wrapped pallets", "declared_value" => 22100.00, "freight" => 2490.00, "insurance" => 221.00, "weights" => [8620, 9480]],
    ["ref" => "TRN-SHP-2026-DEMO-0005", "status" => "STORED", "document_status" => "VERIFIED", "created_at" => "2026-11-18 15:05:00", "eta" => "2026-11-27 10:00:00", "gate_in" => "2026-11-27 09:05:00", "received_at" => "2026-11-28 10:25:00", "stored_at" => "2026-11-28 14:10:00", "origin_country" => "Netherlands", "origin_port" => "Rotterdam Demo Port", "vessel" => "Harbor Light (DEMO)", "line" => "Demo North Sea Freight", "voyage" => "DN507H", "category" => "Medical supplies", "cargo" => "Non-hazardous clinical consumables and sealed healthcare supply cartons for demonstration only", "package_type" => "Cartons on pallets", "declared_value" => 19400.00, "freight" => 2075.00, "insurance" => 194.00, "weights" => [7300, 8120]],
    ["ref" => "TRN-SHP-2026-DEMO-0006", "status" => "PENDING_REVIEW", "document_status" => "PENDING_REVIEW", "created_at" => "2026-11-23 14:39:00", "eta" => "2026-12-21 16:00:00", "gate_in" => null, "received_at" => null, "stored_at" => null, "origin_country" => "United Kingdom", "origin_port" => "Felixstowe Demo Port", "vessel" => "Cedar Coast (DEMO)", "line" => "Demo Coastline Freight", "voyage" => "DF623C", "category" => "Commercial equipment", "cargo" => "Commercial kitchen equipment, stainless fixtures, and replacement components in protective crates", "package_type" => "Crates", "declared_value" => 57800.00, "freight" => 4350.00, "insurance" => 578.00, "weights" => [14100, 12200, 9750]]
];

$backupName = demo_backup_database((string) $db_host, (string) $db_name, (string) $db_user, (string) $db_pass);
$conn->beginTransaction();
try {
    $adapterQuery = $conn->prepare("SELECT id FROM integration_adapters WHERE adapter_key = 'bank_reconciliation' LIMIT 1");
    $adapterQuery->execute();
    $adapterId = $adapterQuery->fetchColumn();
    if (!$adapterId) throw new RuntimeException("Bank reconciliation integration is not configured.");

    $configuredKey = is_string($INTEGRATION_ENCRYPTION_KEY ?? null) ? $INTEGRATION_ENCRYPTION_KEY : "";
    $decodedKey = base64_decode($configuredKey, true);
    $encryptionKey = $decodedKey !== false && strlen($decodedKey) === 32 ? $decodedKey : $configuredKey;
    if (strlen($encryptionKey) !== 32) throw new RuntimeException("Integration encryption key is unavailable.");

    $encryptedAccounts = demo_encrypt(json_encode($bankAccounts, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR), $encryptionKey);
    $credentialQuery = $conn->prepare("SELECT id FROM integration_credentials WHERE integration_id = :integration_id AND field_key = 'bank_accounts' LIMIT 1");
    $credentialQuery->execute([":integration_id" => $adapterId]);
    $credentialId = $credentialQuery->fetchColumn();
    if ($credentialId) {
        $updateCredential = $conn->prepare("UPDATE integration_credentials SET encrypted_value = :value, updated_at = CURRENT_TIMESTAMP WHERE id = :id");
        $updateCredential->execute([":value" => $encryptedAccounts, ":id" => $credentialId]);
    } else {
        $insertCredential = $conn->prepare("INSERT INTO integration_credentials (id, integration_id, field_key, encrypted_value) VALUES (:id, :integration_id, 'bank_accounts', :value)");
        $insertCredential->execute([":id" => demo_uuid(), ":integration_id" => $adapterId, ":value" => $encryptedAccounts]);
    }

    if ($bankAccountsOnly) {
        $conn->commit();
        echo "BANK_ACCOUNTS_OK backup=" . $backupName . " count=" . count($bankAccounts) . " currency=NGN" . PHP_EOL;
        exit(0);
    }

    $shipments = $conn->query("SELECT id, organisation_id, created_at FROM portal_shipments ORDER BY created_at, id FOR UPDATE")->fetchAll(PDO::FETCH_ASSOC);
    if (count($shipments) !== count($specs)) throw new RuntimeException("Expected six local demo shipments; no shipment rows were changed.");

    $containersByShipment = [];
    $containerQuery = $conn->prepare("SELECT id, shipment_id FROM portal_shipment_containers WHERE shipment_id = :shipment_id ORDER BY id FOR UPDATE");
    foreach ($shipments as $shipment) {
        $containerQuery->execute([":shipment_id" => $shipment["id"]]);
        $containersByShipment[(string) $shipment["id"]] = $containerQuery->fetchAll(PDO::FETCH_ASSOC);
        if (!$containersByShipment[(string) $shipment["id"]]) throw new RuntimeException("A demo shipment has no containers.");
    }

    $locations = [];
    foreach (["REC-01", "WH-01-GEN", "WH-03-STO", "INSP-01-PHY", "YRD-01", "YRD-01-IMP"] as $code) {
        $locationQuery = $conn->prepare("SELECT id FROM terminal_locations WHERE code = :code AND status = 'active' LIMIT 1");
        $locationQuery->execute([":code" => $code]);
        $locations[$code] = $locationQuery->fetchColumn();
        if (!$locations[$code]) throw new RuntimeException("Required demo terminal location $code is missing.");
    }
    $overflowLocationQuery = $conn->prepare("SELECT id FROM terminal_locations WHERE code = 'YRD-01-OVF' LIMIT 1");
    $overflowLocationQuery->execute();
    $locations["YRD-01-OVF"] = $overflowLocationQuery->fetchColumn();
    if (!$locations["YRD-01-OVF"]) {
        $locations["YRD-01-OVF"] = demo_uuid();
        $createOverflowLocation = $conn->prepare("INSERT INTO terminal_locations (id, parent_location_id, code, name, description, kind, status, capacity, capacity_unit, change_reason) VALUES (:id, :parent_id, 'YRD-01-OVF', 'Import Yard Overflow Area', 'Synthetic demo overflow location for container staging and movement history.', 'YARD', 'active', 180, 'TEU', 'Added missing overflow location for synthetic demo data')");
        $createOverflowLocation->execute([":id" => $locations["YRD-01-OVF"], ":parent_id" => $locations["YRD-01"]]);
    }

    $allContainerNumbers = [];
    $containerMap = [];
    $itemCounter = 0;
    $updateShipment = $conn->prepare("UPDATE portal_shipments SET shipment_reference=:reference, shipment_type='IMPORT', valuation_basis='CIF', freight_insurance_currency='USD', freight_cost=:freight, insurance_cost=:insurance, bill_of_lading=:bill, booking_number=:booking, vessel_name=:vessel, voyage_number=:voyage, shipping_line=:line, origin_country=:origin_country, origin_port=:origin_port, destination_port='Apapa Demo Terminal, Lagos', expected_arrival=:eta, consignee=:consignee, consignee_email=:email, consignee_phone='DEMO-ONLY', consignee_type='organisation', consignee_organisation_id=NULL, consignee_status='unregistered', consignee_contact_person='Demo Operations Desk', consignee_address=:address, consignee_country='Nigeria', licensed_agent_id=NULL, licensed_agent_name='Example Customs Brokerage Ltd (DEMO)', cargo_description=:cargo, cargo_category=:category, package_type=:package_type, package_count=:package_count, gross_weight=:gross_weight, volume=:volume, dangerous_goods='no', temperature_controlled='no', temperature=NULL, special_instructions=:instructions, customs_reference=:customs_reference, status=:status, document_status=:document_status, created_at=:created_at WHERE id=:id");
    $updateContainer = $conn->prepare("UPDATE portal_shipment_containers SET container_no=:container_no, size=:size, seal_no=:seal_no, package_count=:package_count, gross_weight=:gross_weight, package_type=:package_type, created_at=:created_at, status=:status, gate_in_at=:gate_in_at, received_at=:received_at, stored_at=:stored_at, current_location_id=:location_id, gate_out_at=NULL WHERE id=:id");
    $updateItem = $conn->prepare("UPDATE portal_shipment_container_items SET item_description=:description, quantity=100, unit_of_measure='cartons', unit_value=:unit_value, currency='USD', total_value=:total_value WHERE id=:id");

    foreach ($shipments as $shipmentIndex => $shipment) {
        $spec = $specs[$shipmentIndex];
        $shipmentId = (string) $shipment["id"];
        $shipmentContainers = $containersByShipment[$shipmentId];
        $grossWeight = 0.0;
        $packageCount = 0;
        $volume = 0.0;
        $containerMap[$shipmentId] = [];

        foreach ($shipmentContainers as $containerIndex => $container) {
            $globalContainerNumber = count($allContainerNumbers) + 1;
            $base = "DEMO" . str_pad((string) $globalContainerNumber, 6, "0", STR_PAD_LEFT);
            $containerNo = $base . demo_container_check_digit($base);
            $allContainerNumbers[] = $containerNo;
            $size = $globalContainerNumber % 3 === 0 ? "40FT" : "20FT";
            $packages = 128 + (($globalContainerNumber * 17) % 86);
            $weight = (float) ($spec["weights"][$containerIndex] ?? (9000 + $globalContainerNumber * 240));
            $containerProfile = [
                0 => ["gate" => "2026-11-20 08:25:00", "received" => "2026-11-20 11:40:00", "stored" => "2026-11-20 15:00:00", "location" => "YRD-01-OVF", "status" => "CHARGES_PENDING"],
                1 => ["gate" => null, "received" => null, "stored" => null, "location" => null, "status" => "EXPECTED"],
                2 => ["gate" => "2026-12-02 08:10:00", "received" => "2026-12-03 09:35:00", "stored" => "2026-12-03 13:20:00", "location" => "WH-01-GEN", "status" => "CHARGES_PENDING"],
                3 => ["gate" => null, "received" => null, "stored" => null, "location" => null, "status" => "EXPECTED"],
                4 => ["gate" => "2026-11-27 09:05:00", "received" => "2026-11-28 10:25:00", "stored" => "2026-11-28 14:10:00", "location" => "WH-03-STO", "status" => "IN_WAREHOUSE"],
                5 => ["gate" => null, "received" => null, "stored" => null, "location" => null, "status" => "EXPECTED"]
            ][$shipmentIndex];
            $locationId = $containerProfile["location"] === null ? null : $locations[$containerProfile["location"]];
            $seal = "DEMO-SEAL-2026-" . str_pad((string) $globalContainerNumber, 4, "0", STR_PAD_LEFT);
            $containerMap[$shipmentId][] = ["id" => (string) $container["id"], "container_no" => $containerNo, "size" => $size, "seal_no" => $seal, "package_count" => $packages, "gross_weight" => $weight, "location_id" => $locationId];
            $updateContainer->execute([
                ":container_no" => $containerNo,
                ":size" => $size,
                ":seal_no" => $seal,
                ":package_count" => $packages,
                ":gross_weight" => number_format($weight, 3, ".", ""),
                ":package_type" => $spec["package_type"],
                ":created_at" => $spec["created_at"],
                ":status" => $containerProfile["status"],
                ":gate_in_at" => $containerProfile["gate"],
                ":received_at" => $containerProfile["received"],
                ":stored_at" => $containerProfile["stored"],
                ":location_id" => $locationId,
                ":id" => $container["id"]
            ]);

            $grossWeight += $weight;
            $packageCount += $packages;
            $volume += $size === "40FT" ? 67.7 : 33.2;
            $lineQuery = $conn->prepare("SELECT id FROM portal_shipment_container_items WHERE container_id = :container_id ORDER BY id");
            $lineQuery->execute([":container_id" => $container["id"]]);
            $lineIds = $lineQuery->fetchAll(PDO::FETCH_COLUMN);
            foreach ($lineIds as $lineIndex => $lineId) {
                $lineValue = round((float) $spec["declared_value"] / max(1, count($shipmentContainers) * 2), 2);
                $variant = $lineIndex === 0 ? "primary cargo lot" : "associated component lot";
                $description = "DEMO ONLY — " . $variant . ": " . $spec["cargo"];
                $updateItem->execute([
                    ":description" => mb_substr($description, 0, 500),
                    ":unit_value" => number_format($lineValue / 100, 4, ".", ""),
                    ":total_value" => number_format($lineValue, 2, ".", ""),
                    ":id" => $lineId
                ]);
                $itemCounter++;
            }
        }

        $shipmentProfile = [
            "consignee" => "Example Importer " . str_pad((string) ($shipmentIndex + 1), 2, "0", STR_PAD_LEFT) . " Ltd (DEMO)",
            "email" => "demo+shipment" . ($shipmentIndex + 1) . "@example.com",
            "address" => "Synthetic demonstration record only — Demo Logistics Estate, Apapa, Lagos, Nigeria.",
            "instructions" => "SYNTHETIC DEMO DATA ONLY. This shipment, its contacts, cargo, references, and events are fictional examples; do not use for customs filing, payment, release, or live terminal operations."
        ];
        $updateShipment->execute([
            ":reference" => $spec["ref"],
            ":freight" => number_format((float) $spec["freight"], 2, ".", ""),
            ":insurance" => number_format((float) $spec["insurance"], 2, ".", ""),
            ":bill" => "DEMO-BL-2026-" . str_pad((string) ($shipmentIndex + 1), 4, "0", STR_PAD_LEFT),
            ":booking" => "DEMO-BKG-2026-" . str_pad((string) ($shipmentIndex + 1), 4, "0", STR_PAD_LEFT),
            ":vessel" => $spec["vessel"],
            ":voyage" => $spec["voyage"],
            ":line" => $spec["line"],
            ":origin_country" => $spec["origin_country"],
            ":origin_port" => $spec["origin_port"],
            ":eta" => $spec["eta"],
            ":consignee" => $shipmentProfile["consignee"],
            ":email" => $shipmentProfile["email"],
            ":address" => $shipmentProfile["address"],
            ":cargo" => $spec["cargo"],
            ":category" => $spec["category"],
            ":package_type" => $spec["package_type"],
            ":package_count" => number_format($packageCount, 2, ".", ""),
            ":gross_weight" => number_format($grossWeight, 3, ".", ""),
            ":volume" => number_format($volume, 3, ".", ""),
            ":instructions" => $shipmentProfile["instructions"],
            ":customs_reference" => "DEMO-CUS-2026-" . str_pad((string) ($shipmentIndex + 1), 4, "0", STR_PAD_LEFT),
            ":status" => $spec["status"],
            ":document_status" => $spec["document_status"],
            ":created_at" => $spec["created_at"],
            ":id" => $shipmentId
        ]);
    }

    $shipment1 = $shipments[0];
    $shipment3 = $shipments[2];
    $shipment1Id = (string) $shipment1["id"];
    $shipment3Id = (string) $shipment3["id"];
    $containers1 = $containerMap[$shipment1Id];
    $containers3 = $containerMap[$shipment3Id];
    if (count($containers1) < 2 || count($containers3) < 2) throw new RuntimeException("The gate, receiving, and storage demo flows require two-container shipments.");

    $appointment = $conn->query("SELECT id, vehicle_id, driver_id, created_by FROM gate_appointments ORDER BY created_at, id LIMIT 1 FOR UPDATE")->fetch(PDO::FETCH_ASSOC);
    $pass = $conn->query("SELECT id FROM gate_passes ORDER BY issued_at, id LIMIT 1 FOR UPDATE")->fetch(PDO::FETCH_ASSOC);
    $movement = $conn->query("SELECT id FROM gate_movement_records ORDER BY movement_at, id LIMIT 1 FOR UPDATE")->fetch(PDO::FETCH_ASSOC);
    if (!$appointment || !$pass || !$movement) throw new RuntimeException("Expected local demo gate records are missing.");
    $appointmentRef = "DEMO-GATE-2026-0003";
    $passCode = "DEMO-PASS-2026-0003";
    $gateLane = $conn->query("SELECT id FROM gate_lanes WHERE code = 'GIN-01' LIMIT 1")->fetchColumn();
    $appointmentUpdate = $conn->prepare("UPDATE gate_appointments SET organisation_id=:organisation_id, booking_ref=:booking_ref, appointment_date='2026-12-02', slot_time='08:00-09:00', status='Completed' WHERE id=:id");
    $appointmentUpdate->execute([":organisation_id" => $shipment3["organisation_id"], ":booking_ref" => $appointmentRef, ":id" => $appointment["id"]]);
    $appointmentContainerUpdate = $conn->prepare("UPDATE gate_appointment_containers SET container_no=:container_no WHERE appointment_id=:appointment_id ORDER BY id LIMIT 1");
    $appointmentContainerRows = $conn->prepare("SELECT id FROM gate_appointment_containers WHERE appointment_id=:appointment_id ORDER BY id");
    $appointmentContainerRows->execute([":appointment_id" => $appointment["id"]]);
    foreach (array_values($appointmentContainerRows->fetchAll(PDO::FETCH_COLUMN)) as $index => $appointmentContainerId) {
        if (!isset($containers3[$index])) break;
        $update = $conn->prepare("UPDATE gate_appointment_containers SET container_no=:container_no WHERE id=:id");
        $update->execute([":container_no" => $containers3[$index]["container_no"], ":id" => $appointmentContainerId]);
    }
    $passUpdate = $conn->prepare("UPDATE gate_passes SET organisation_id=:organisation_id, pass_code=:pass_code, appointment_id=:appointment_id, vehicle_id=:vehicle_id, driver_id=:driver_id, type='Terminal Entry', status='Redeemed', issued_at='2026-12-02 07:50:00' WHERE id=:id");
    $passUpdate->execute([":organisation_id" => $shipment3["organisation_id"], ":pass_code" => $passCode, ":appointment_id" => $appointment["id"], ":vehicle_id" => $appointment["vehicle_id"], ":driver_id" => $appointment["driver_id"], ":id" => $pass["id"]]);
    $movementUpdate = $conn->prepare("UPDATE gate_movement_records SET appointment_id=:appointment_id, gate_pass_id=:gate_pass_id, vehicle_id=:vehicle_id, driver_id=:driver_id, gate_lane_id=:lane_id, direction='in', decision='ADMIT', reason='DEMO ONLY — inbound container admission after appointment, pass, seal, and vehicle checks.', gate_in_evidence='DEMO-EVIDENCE-GATE-IN-2026-0003', movement_at='2026-12-02 08:25:00' WHERE id=:id");
    $movementUpdate->execute([":appointment_id" => $appointment["id"], ":gate_pass_id" => $pass["id"], ":vehicle_id" => $appointment["vehicle_id"], ":driver_id" => $appointment["driver_id"], ":lane_id" => $gateLane ?: null, ":id" => $movement["id"]]);

    $receiving = $conn->query("SELECT id FROM portal_receiving ORDER BY created_at, id LIMIT 1 FOR UPDATE")->fetch(PDO::FETCH_ASSOC);
    if (!$receiving) throw new RuntimeException("Expected local demo receiving record is missing.");
    $receivingRef = "DEMO-RCV-2026-0003";
    $receivingUpdate = $conn->prepare("UPDATE portal_receiving SET receiving_reference=:reference, shipment_id=:shipment_id, gate_pass_number=:pass, status='COMPLETED', total_containers=2, received_containers=2, discrepancy_containers=0, started_at='2026-12-03 08:30:00', completed_at='2026-12-03 09:35:00', remarks='SYNTHETIC DEMO ONLY — receiving sample with seal and package counts reconciled to the inbound manifest.' WHERE id=:id");
    $receivingUpdate->execute([":reference" => $receivingRef, ":shipment_id" => $shipment3Id, ":pass" => $passCode, ":id" => $receiving["id"]]);
    $receivingContainers = $conn->prepare("SELECT id FROM portal_receiving_containers WHERE receiving_id=:receiving_id ORDER BY id");
    $receivingContainers->execute([":receiving_id" => $receiving["id"]]);
    $receivingRows = $receivingContainers->fetchAll(PDO::FETCH_COLUMN);
    foreach ($receivingRows as $index => $rowId) {
        if (!isset($containers3[$index])) break;
        $container = $containers3[$index];
        $update = $conn->prepare("UPDATE portal_receiving_containers SET shipment_id=:shipment_id, container_id=:container_id, container_no=:container_no, gate_pass_number=:pass, expected_seal_no=:expected_seal, actual_seal_no=:actual_seal, condition_status='GOOD', actual_weight=:weight, receiving_location='Main Bonded Warehouse (DEMO)', receiving_location_id=:location_id, damage_proof_path=NULL, receiving_status='RECEIVED', remarks='SYNTHETIC DEMO ONLY — sample seal and package-count check passed.', received_at='2026-12-03 09:35:00' WHERE id=:id");
        $update->execute([":shipment_id" => $shipment3Id, ":container_id" => $container["id"], ":container_no" => $container["container_no"], ":pass" => $passCode, ":expected_seal" => $container["seal_no"], ":actual_seal" => $container["seal_no"], ":weight" => number_format((float)$container["gross_weight"], 3, ".", ""), ":location_id" => $locations["WH-01-GEN"], ":id" => $rowId]);
    }
    $receivingDocuments = $conn->prepare("UPDATE portal_receiving_documents SET shipment_id=:shipment_id WHERE receiving_id=:receiving_id");
    $receivingDocuments->execute([":shipment_id" => $shipment3Id, ":receiving_id" => $receiving["id"]]);

    $examination = $conn->query("SELECT id FROM terminal_examinations ORDER BY created_at, id LIMIT 1 FOR UPDATE")->fetch(PDO::FETCH_ASSOC);
    if (!$examination) throw new RuntimeException("Expected local demo examination record is missing.");
    $examUpdate = $conn->prepare("UPDATE terminal_examinations SET reference='DEMO-EXM-2026-0001', container_id=:container_id, shipment_id=:shipment_id, examination_type='PHYSICAL', location_id=:location_id, scheduled_date='2026-11-28', scheduled_time='09:30:00', priority='NORMAL', instructions='SYNTHETIC DEMO ONLY — cross-check sample seal, declared package count, and visible cargo condition. This is not a customs instruction.', status='COMPLETED', findings='DEMO finding: sample seal intact; declared package count reconciled; no visible damage recorded.', remarks='Fictional demonstration inspection; no real cargo was examined.', review_remarks='DEMO ONLY — example review text, not a regulatory clearance.', completed_at='2026-11-28 11:10:00', reviewed_at='2026-11-28 12:00:00' WHERE id=:id");
    $examUpdate->execute([":container_id" => $containers1[0]["id"], ":shipment_id" => $shipment1Id, ":location_id" => $locations["INSP-01-PHY"], ":id" => $examination["id"]]);

    $warehouseRows = $conn->query("SELECT id FROM terminal_warehouse_movements ORDER BY created_at, id FOR UPDATE")->fetchAll(PDO::FETCH_COLUMN);
    foreach ($warehouseRows as $index => $rowId) {
        if (!isset($containers3[$index])) break;
        $update = $conn->prepare("UPDATE terminal_warehouse_movements SET movement_reference=:reference, shipment_id=:shipment_id, container_id=:container_id, from_location_id=:from_location, to_location_id=:to_location, remarks='SYNTHETIC DEMO ONLY — put-away after inbound receiving checks.', completed_at=:completed_at, created_at=:created_at WHERE id=:id");
        $time = $index === 0 ? "2026-12-03 10:10:00" : "2026-12-03 10:25:00";
        $update->execute([":reference" => "DEMO-WH-MOVE-2026-000" . ($index + 1), ":shipment_id" => $shipment3Id, ":container_id" => $containers3[$index]["id"], ":from_location" => $locations["REC-01"], ":to_location" => $locations["WH-01-GEN"], ":completed_at" => $time, ":created_at" => $time, ":id" => $rowId]);
    }

    $yardRows = $conn->query("SELECT id FROM terminal_yard_movements ORDER BY created_at, id FOR UPDATE")->fetchAll(PDO::FETCH_COLUMN);
    foreach ($yardRows as $index => $rowId) {
        if (!isset($containers1[$index])) break;
        $update = $conn->prepare("UPDATE terminal_yard_movements SET movement_reference=:reference, shipment_id=:shipment_id, container_id=:container_id, from_location_id=:from_location, to_location_id=:to_location, equipment_id=NULL, remarks='SYNTHETIC DEMO ONLY — container re-slotted to the designated overflow yard.', completed_at=:completed_at, created_at=:created_at WHERE id=:id");
        $time = $index === 0 ? "2026-11-29 09:10:00" : "2026-11-29 09:25:00";
        $update->execute([":reference" => "DEMO-YRD-MOVE-2026-000" . ($index + 1), ":shipment_id" => $shipment1Id, ":container_id" => $containers1[$index]["id"], ":from_location" => $locations["YRD-01-IMP"], ":to_location" => $locations["YRD-01-OVF"], ":completed_at" => $time, ":created_at" => $time, ":id" => $rowId]);
    }

    $charges = $conn->prepare("SELECT id, container_id, daily_amount, amount_paid FROM storage_container_daily_charges WHERE shipment_id=:shipment_id ORDER BY charge_date, id FOR UPDATE");
    $charges->execute([":shipment_id" => $shipment1Id]);
    $chargeRows = $charges->fetchAll(PDO::FETCH_ASSOC);
    foreach ($chargeRows as $index => $charge) {
        $container = $containers1[$index % count($containers1)];
        $chargeDate = $index === 0 ? "2026-12-08" : "2026-12-09";
        $day = 19 + $index;
        $update = $conn->prepare("UPDATE storage_container_daily_charges SET container_id=:container_id, shipment_id=:shipment_id, container_no=:container_no, container_size=:container_size, charge_date=:charge_date, stored_at='2026-11-20 15:00:00', storage_day=:storage_day, free_days=7, is_overstay=1, amount_outstanding=GREATEST(daily_amount-amount_paid,0), payment_status=CASE WHEN amount_paid>=daily_amount THEN 'PAID' WHEN amount_paid>0 THEN 'PARTIALLY_PAID' ELSE 'UNPAID' END, paid_at=CASE WHEN amount_paid>=daily_amount THEN COALESCE(paid_at,CURRENT_TIMESTAMP) ELSE NULL END, waived_at=NULL, waived_by=NULL, invoice_id=NULL WHERE id=:id");
        $update->execute([":container_id" => $container["id"], ":shipment_id" => $shipment1Id, ":container_no" => $container["container_no"], ":container_size" => $container["size"], ":charge_date" => $chargeDate, ":storage_day" => $day, ":id" => $charge["id"]]);
    }

    $manifest = $conn->query("SELECT id, created_by FROM operation_manifests ORDER BY received_at, id LIMIT 1 FOR UPDATE")->fetch(PDO::FETCH_ASSOC);
    if ($manifest) {
        $manifestUpdate = $conn->prepare("UPDATE operation_manifests SET organisation_id=:organisation_id, manifest_ref='DEMO-MNF-2026-0003', bill_of_lading='DEMO-BL-2026-0003', vessel=:vessel, shipping_line=:line, origin_port=:origin_port, eta='2026-12-02 06:00', containers=2, packages=:packages, gross_weight=:gross_weight, consignee='Example Importer 03 Ltd (DEMO)', consignee_type='organisation', consignee_organisation_id=NULL, agent='Example Customs Brokerage Ltd (DEMO)', agent_organisation_id=NULL, source='Manual', status='Validated', notes='SYNTHETIC DEMO ONLY — sample pre-advice matched to fictional shipment TRN-SHP-2026-DEMO-0003.', matched_shipment_id=:shipment_id, validated_by=created_by, validated_at='2026-12-02 07:00:00', received_at='2026-12-02 07:00:00', consignee_email='demo+shipment3@example.com', consignee_phone='DEMO-ONLY', consignee_address='Synthetic demo record only — Demo Logistics Estate, Apapa, Lagos.', consignee_status='unregistered' WHERE id=:id");
        $manifestUpdate->execute([":organisation_id" => $shipment3["organisation_id"], ":vessel" => $specs[2]["vessel"], ":line" => $specs[2]["line"], ":origin_port" => $specs[2]["origin_port"], ":packages" => $containers3[0]["package_count"] + $containers3[1]["package_count"], ":gross_weight" => number_format($containers3[0]["gross_weight"] + $containers3[1]["gross_weight"], 3, ".", ""), ":shipment_id" => $shipment3Id, ":id" => $manifest["id"]]);
        $manifestContainers = $conn->prepare("SELECT id FROM operation_manifest_containers WHERE manifest_id=:manifest_id ORDER BY id");
        $manifestContainers->execute([":manifest_id" => $manifest["id"]]);
        foreach ($manifestContainers->fetchAll(PDO::FETCH_COLUMN) as $index => $rowId) {
            if (!isset($containers3[$index])) break;
            $container = $containers3[$index];
            $update = $conn->prepare("UPDATE operation_manifest_containers SET container_no=:container_no, seal_no=:seal_no, size=:size, package_count=:package_count, gross_weight=:gross_weight, matched_shipment_id=:shipment_id, matched_shipment_container_id=:container_id WHERE id=:id");
            $update->execute([":container_no" => $container["container_no"], ":seal_no" => $container["seal_no"], ":size" => $container["size"], ":package_count" => $container["package_count"], ":gross_weight" => number_format($container["gross_weight"], 3, ".", ""), ":shipment_id" => $shipment3Id, ":container_id" => $container["id"], ":id" => $rowId]);
        }
        $matches = $conn->prepare("UPDATE operation_manifest_shipment_matches SET shipment_id=:shipment_id, match_method='DEMO_MANUAL', notes='SYNTHETIC DEMO ONLY — example manifest-to-shipment match.', matched_at='2026-12-02 07:05:00' WHERE manifest_id=:manifest_id");
        $matches->execute([":shipment_id" => $shipment3Id, ":manifest_id" => $manifest["id"]]);
    }

    $itemReferenceUpdate = $conn->prepare("UPDATE finance_invoice_items ii INNER JOIN portal_shipments s ON s.id=ii.shipment_id INNER JOIN portal_shipment_containers c ON c.id=ii.container_id SET ii.shipment_reference=s.shipment_reference, ii.bill_of_lading=s.bill_of_lading, ii.container_no=c.container_no WHERE ii.shipment_id IS NOT NULL");
    $itemReferenceUpdate->execute();
    $invoiceGroups = $conn->query("SELECT i.id, s.shipment_reference, COUNT(ii.id) AS item_count FROM finance_invoices i INNER JOIN finance_invoice_items ii ON ii.invoice_id=i.id INNER JOIN portal_shipments s ON s.id=ii.shipment_id GROUP BY i.id,s.shipment_reference")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($invoiceGroups as $invoice) {
        $description = "Terminal Delivery Charge · " . $invoice["shipment_reference"] . " · " . (int)$invoice["item_count"] . " container line items (DEMO)";
        $update = $conn->prepare("UPDATE finance_invoices SET description=:description WHERE id=:id");
        $update->execute([":description" => $description, ":id" => $invoice["id"]]);
    }

    $locationCleanup = $conn->prepare("UPDATE terminal_locations SET code='WH-03-QA', name='Quality Assurance Staging Bay', description='Synthetic demo staging location for cargo verification and sampling.', change_reason='Cleaned up demo terminal reference data' WHERE code='SA' AND name='testss'");
    $locationCleanup->execute();

    $conn->commit();
    echo "DEMO_DATA_OK backup=" . $backupName . " bank_accounts=" . count($bankAccounts) . " shipments=" . count($shipments) . " containers=" . count($allContainerNumbers) . " item_lines=" . $itemCounter . " overstay_charges=" . count($chargeRows) . PHP_EOL;
} catch (Throwable $error) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Synthetic demo data update failed: " . $error->getMessage());
    throw $error;
}
