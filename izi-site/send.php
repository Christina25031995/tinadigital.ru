<?php
// Заявка с сайта izi → почта команды (раздел «Команда» в админке).
header('Content-Type: application/json; charset=utf-8'); date_default_timezone_set('Europe/Moscow');
function s0($v): string { return mb_substr(preg_replace('/\s+/', ' ', (string)$v), 0, 300); }
$o = $_SERVER['HTTP_ORIGIN'] ?? ''; if (in_array($o, ['https://tinadigital.ru', 'https://izi-3d.ru', 'http://izi-3d.ru'])) header('Access-Control-Allow-Origin: ' . $o);
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !empty($_POST['site'])) { echo '{"ok":false}'; exit; }
$f = function($k, $n = 300) { return mb_substr(trim(str_replace(["\r", "\n", "\t"], ' ', $_POST[$k] ?? '')), 0, $n); };
$role = $f('role', 10);
if ($role === 'buyer') {
  $email = $f('email', 120); if (!filter_var($email, FILTER_VALIDATE_EMAIL) || empty($_POST['agree'])) { echo '{"ok":false}'; exit; }
  $company = 'Покупатель'; $contact = $email; $product = $f('product') . ' · номер: ' . $f('serial', 60); $name = 'рассылки: ' . (empty($_POST['mail_ok']) ? 'нет' : 'да');
} elseif ($role === 'brand') {
  $company = $f('company'); $contact = $f('contact'); $name = $f('name'); $product = $f('product_b') . ' · где продаёт: ' . $f('where');
  if ($company === '' || $contact === '' || empty($_POST['agree_b'])) { echo '{"ok":false}'; exit; }
} else {
  $company = $f('company'); $contact = $f('contact'); $product = $f('product'); $name = $f('name');
  $who = ['maker' => 'Производитель', 'seller' => 'Продавец', 'buyer' => 'Покупатель'][$f('who', 10)] ?? ''; if ($who === 'Покупатель' && $company === '') $company = 'Покупатель';
  if ($company === '' || $contact === '' || empty($_POST['agree'])) { echo '{"ok":false}'; exit; }
}
$who = $who ?? '';
// Бот: нет выбора «кто вы», форма отправлена без касания или быстрее 4 секунд, имя повторено в поле товара. Письмо не шлём, заявку в админке оставляем с пометкой.
$same = $name !== '' && mb_strtolower($name) === mb_strtolower($product);
$bot = $role === '' && ($who === '' || (int)($_POST['h'] ?? 0) !== 1 || (int)($_POST['t'] ?? 0) < 4 || $same);
$kind = $bot ? 'Похоже на бота' : ($role === 'buyer' ? 'Регистрация покупателя' : ($role === 'brand' ? 'Регистрация производителя' : ($who === 'Покупатель' ? 'Вопрос покупателя' : 'Заявка на пилот')));
$host = preg_replace('/[^a-z0-9.-]/i', '', $_SERVER['HTTP_HOST'] ?? 'izi-3d.ru');
$body = "$kind izi\n\nКто: $who\nКомпания: $company\nТовар: $product\nКонтакт: $contact\nИмя: $name\n\nОтветили? Отметьте в админке: https://izi-3d.ru/lk/#leads\nСтраница: " . s0($_SERVER['HTTP_REFERER'] ?? '') . "\nВремя: " . date('d.m.Y H:i');
$subj = '=?UTF-8?B?' . base64_encode("izi: $kind, " . ($name ?: $company)) . '?=';
$hdr = "From: izi <noreply@$host>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit";
$to = ['belovachristina@mail.ru'];
if (is_file(__DIR__ . '/api/store.php')) try { require __DIR__ . '/api/store.php'; $to = staff_emails($to[0]); } catch (Throwable $e) { error_log('izi send: ' . $e->getMessage()); }
$ok = $bot; if (!$bot) foreach ($to as $t) $ok = (PHP_SAPI === 'cli-server' ? (bool)file_put_contents(data_dir() . '/mail.log', "TO $t\n$body\n----\n", FILE_APPEND) : mail($t, $subj, $body, $hdr, "-fnoreply@$host")) || $ok;
@file_put_contents(__DIR__ . '/.leads.log', date('c') . "\t$kind\t$company\t$product\t$contact\t$name\t$who\n", FILE_APPEND);
echo json_encode(['ok' => (bool)$ok]);
