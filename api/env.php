<?php
    ini_set('display_errors', 1);
    ini_set('display_startup_errors', 1);
    error_reporting(E_ALL);
    // error_reporting(0);
    ob_start();
    // ob_end_clean();
    
    if (session_status() === PHP_SESSION_NONE) session_start();
    
    $db_host = "localhost";
    $db_name = "tbw";
    $db_user = "root";
    $db_pass = "";

    // $db_user = "hqf";
    // $db_pass = "2VKbE88C@wNKCyp";

    $baseURL = "http://localhost:8080/";
    $apiURL = "https://api.trinubondedwarehouse.com/";

    $redis_ip = "192.168.205.67";
    $redis_port = 6379;
    $redis_password="Group2020@";
    // $redis_password='VFFq#SR4s*gcT%bmUQ=7K';
    
    $admin_email = "admin@trinubondedwarehouse.com";

    $mfa_key = "8227adcc2200e3bb07c8eb44db8eaf3de06bf261662c889a3a0f2a01963a681b";
    $INTEGRATION_ENCRYPTION_KEY = 'WANZ2f/letvPdFuHgKDxxfU7Z8oAG2U9UO+8567xY2E=';

    $rate_limit_secret="adbe29903c9765ad07eb505666e0e012d0f507cb7d1a8909f10c55bc76558f4f";
    $rate_limit_failed_closed=0;
    