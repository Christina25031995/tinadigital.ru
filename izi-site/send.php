<?php
// Заявка с сайта izi → почта Тины. Адрес получателя только здесь, на сервере.
header('Content-Type: application/json; charset=utf-8');
$o = $_SERVER['HTTP_ORIGIN'] ?? ''; if (in_array($o, ['https://tinadigital.ru', 'https://izi-3d.ru', 'http://izi-3d.ru'])) header('Access-Control-Allow-Origin: ' . $o);
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !empty($_POST['site'])) { echo '{"ok":false}'; exit; }
$f = function($k, $n = 300) { return mb_substr(trim(str_replace(["\r", "\n"], ' ', $_POST[$k] ?? '')), 0, $n); };
$company = $f('company'); $contact = $f('contact'); $product = $f('product'); $name = $f('name');
if ($company === '' || $contact === '' || empty($_POST['agree'])) { echo '{"ok":false}'; exit; }
$host = preg_replace('/[^a-z0-9.-]/i', '', $_SERVER['HTTP_HOST'] ?? 'izi-3d.ru');
$body = "Заявка на пилот izi\n\nКомпания: $company\nТовар: $product\nКонтакт: $contact\nИмя: $name\n\nСтраница: " . ($_SERVER['HTTP_REFERER'] ?? '') . "\nВремя: " . date('d.m.Y H:i');
$subj = '=?UTF-8?B?' . base64_encode("izi: заявка от $company") . '?=';
$hdr = "From: izi <noreply@$host>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit";
$ok = mail('belovachristina@mail.ru', $subj, $body, $hdr, "-fnoreply@$host");
@file_put_contents(__DIR__ . '/.leads.log', date('c') . "\t$company\t$product\t$contact\t$name\n", FILE_APPEND);
echo json_encode(['ok' => (bool)$ok]);
