<?php
// Заявка с сайта izi → почта команды (раздел «Команда» в админке).
header('Content-Type: application/json; charset=utf-8');
$o = $_SERVER['HTTP_ORIGIN'] ?? ''; if (in_array($o, ['https://tinadigital.ru', 'https://izi-3d.ru', 'http://izi-3d.ru'])) header('Access-Control-Allow-Origin: ' . $o);
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !empty($_POST['site'])) { echo '{"ok":false}'; exit; }
$f = function($k, $n = 300) { return mb_substr(trim(str_replace(["\r", "\n"], ' ', $_POST[$k] ?? '')), 0, $n); };
$role = $f('role', 10);
if ($role === 'buyer') {
  $email = $f('email', 120); if (!filter_var($email, FILTER_VALIDATE_EMAIL) || empty($_POST['agree'])) { echo '{"ok":false}'; exit; }
  $company = 'Покупатель'; $contact = $email; $product = $f('product') . ' · номер: ' . $f('serial', 60); $name = 'рассылки: ' . (empty($_POST['mail_ok']) ? 'нет' : 'да');
} elseif ($role === 'brand') {
  $company = $f('company'); $contact = $f('contact'); $name = $f('name'); $product = $f('product_b') . ' · где продаёт: ' . $f('where');
  if ($company === '' || $contact === '' || empty($_POST['agree_b'])) { echo '{"ok":false}'; exit; }
} else {
  $company = $f('company'); $contact = $f('contact'); $product = $f('product'); $name = $f('name');
  if ($company === '' || $contact === '' || empty($_POST['agree'])) { echo '{"ok":false}'; exit; }
}
$kind = $role === 'buyer' ? 'Регистрация покупателя' : ($role === 'brand' ? 'Регистрация производителя' : 'Заявка на пилот');
$host = preg_replace('/[^a-z0-9.-]/i', '', $_SERVER['HTTP_HOST'] ?? 'izi-3d.ru');
$body = "$kind izi\n\nКомпания: $company\nТовар: $product\nКонтакт: $contact\nИмя: $name\n\nСтраница: " . ($_SERVER['HTTP_REFERER'] ?? '') . "\nВремя: " . date('d.m.Y H:i');
$subj = '=?UTF-8?B?' . base64_encode("izi: $kind, $company") . '?=';
$hdr = "From: izi <noreply@$host>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit";
$to = ['belovachristina@mail.ru'];
if (is_file(__DIR__ . '/api/store.php')) try { require __DIR__ . '/api/store.php'; $to = staff_emails($to[0]); } catch (Throwable $e) { error_log('izi send: ' . $e->getMessage()); }
$ok = false; foreach ($to as $t) $ok = (PHP_SAPI === 'cli-server' ? (bool)file_put_contents(data_dir() . '/mail.log', "TO $t\n$body\n----\n", FILE_APPEND) : mail($t, $subj, $body, $hdr, "-fnoreply@$host")) || $ok;
@file_put_contents(__DIR__ . '/.leads.log', date('c') . "\t$kind\t$company\t$product\t$contact\t$name\n", FILE_APPEND);
echo json_encode(['ok' => (bool)$ok]);
