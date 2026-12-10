<?php

if (defined("FINANCE_WEBHOOK_REQUEST") && FINANCE_WEBHOOK_REQUEST === true) {
    require_once dirname(__DIR__, 2) . "/include/set-header.php";
} else {
    require_once dirname(__DIR__, 2) . "/include/verify-user.php";
}
