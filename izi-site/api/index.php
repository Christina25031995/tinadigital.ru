<?php
// izi: кабинеты покупателя и производителя. Один файл, SQLite, сессии PHP.
// База лежит вне папки сайта (или в api/data с запретом доступа), в репозиторий не попадает.
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

const ADMIN_EMAIL = 'belovachristina@mail.ru';
const NOTIFY = 'belovachristina@mail.ru';
// Версия оферты для производителей. Пустая строка: оферта ещё не опубликована, согласие не требуем.
const OFFER = '';
// Дата текста согласий на странице входа. Меняется текст, меняем и дату: у каждого покупателя видно, с чем он согласился.
const CONSENT = '2026-12-28';
// Как покупатель хочет получить деталь
// Виды обращений покупателя
const KINDS_IN = ['part', 'defect', 'help'];
const WAYS = ['cdek' => 'Пункт СДЭК', 'post' => 'Почта России', 'yandex' => 'Пункт Яндекс Доставки', 'wb' => 'Пункт Wildberries (WB Track)', 'ozon' => 'Пункт Ozon (посылка)', 'door' => 'Курьер до двери'];
require __DIR__ . '/store.php';
require __DIR__ . '/backup.php';

function out($d, int $code = 200) { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function err(string $m, int $code = 400) { out(['ok' => false, 'error' => $m], $code); }

function now(): string { return date('c'); }
function s($v, int $n = 200): string { return mb_substr(trim(str_replace(["\r", "\n", "\t"], ' ', (string)($v ?? ''))), 0, $n); }
function body(): array {
  static $b = null; if ($b !== null) return $b;
  $raw = file_get_contents('php://input') ?: '';
  $b = json_decode($raw, true); if (!is_array($b)) $b = $_POST;
  return $b;
}
function mask(string $e): string { $p = strpos($e, '@'); return $p === false ? $e : mb_substr($e, 0, 1) . '***' . substr($e, $p); }
function mail_to(string $to, string $subj, string $text): void {
  if (PHP_SAPI === 'cli-server') { file_put_contents(data_dir() . '/mail.log', "TO $to\n$subj\n$text\n----\n", FILE_APPEND); return; }
  $host = 'izi-3d.ru';
  $ok = @mail($to, '=?UTF-8?B?' . base64_encode($subj) . '?=', $text, "From: izi <noreply@$host>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit", "-fnoreply@$host"); if (!$ok) error_log("izi: письмо не ушло, $subj");
}
function notify(string $subj, string $text): void { foreach (staff_emails(NOTIFY) as $to) mail_to($to, str_replace(["\r", "\n"], ' ', $subj), $text); }

function phone_ok(string $p): ?string { $d = preg_replace('/\D/', '', $p); if (strlen($d) === 11 && $d[0] === '8') $d[0] = '7'; if (strlen($d) === 10) $d = '7' . $d; return strlen($d) >= 11 && strlen($d) <= 15 ? '+' . $d : null; }
function inn_ok(string $i): bool {
  if (!preg_match('/^(\d{10}|\d{12})$/', $i) || !(int)$i) return false;
  $c = function (array $k) use ($i) { $s = 0; foreach ($k as $n => $w) $s += $w * (int)$i[$n]; return $s % 11 % 10; };
  if (strlen($i) === 10) return $c([2,4,10,3,5,9,4,6,8]) === (int)$i[9];
  return $c([7,2,4,10,3,5,9,4,6,8]) === (int)$i[10] && $c([3,7,2,4,10,3,5,9,4,6,8]) === (int)$i[11];
}
function slug_norm($s): string { return preg_replace('/[^a-z0-9-]/', '', strtolower(s($s, 60))); }
function date_ok($d): string { $d = s($d, 10); return preg_match('/^20\d\d-\d\d-\d\d$/', $d) && checkdate((int)substr($d, 5, 2), (int)substr($d, 8, 2), (int)substr($d, 0, 4)) && $d <= date('Y-m-d') ? $d : ''; }
// Товар по номеру с наклейки, а если номера нет в базе, то по адресу инструкции, с которой пришёл покупатель.
function product_for(string $serial, string $slug): ?int {
  if ($serial !== '' && ($p = product_by_serial($serial))) return (int)$p['id'];
  if ($slug === '') return null;
  // со страницы документов приходит номер товара: у него может не быть 3D-инструкции
  if (preg_match('/^id-(\d+)$/', $slug, $m)) { $q = db()->prepare('SELECT id FROM products WHERE id=?'); $q->execute([(int)$m[1]]); $id = $q->fetchColumn(); return $id ? (int)$id : null; }
  $q = db()->prepare('SELECT id FROM products WHERE slug=? ORDER BY brand_id IS NULL, id DESC'); $q->execute([$slug]);
  $id = $q->fetchColumn(); return $id ? (int)$id : null;
}

$a = $_GET['a'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

// Предел обращений: $n за 10 минут с одного адреса. Сам адрес не храним, только отпечаток.
// Сводка обращений по товарам: за период и за всё время. Обращение: заявка покупателя любого вида или оценка шага 1–2.
function appeals(array $products, string $from): array {
  $rows = []; $ids = array_map('intval', array_column($products, 'id')) ?: [0]; $in = implode(',', $ids);
  $rq = []; foreach (db()->query("SELECT i.product_id pid, CASE WHEN r.kind IN ('defect','help') THEN r.kind ELSE 'part' END k, SUM(CASE WHEN r.created >= " . db()->quote($from) . " THEN 1 ELSE 0 END) n, COUNT(*) a FROM requests r JOIN items i ON i.id=r.item_id WHERE i.product_id IN ($in) GROUP BY i.product_id, k")->fetchAll() as $x) $rq[(int)$x['pid']][$x['k']] = [(int)$x['n'], (int)$x['a']];
  $seen = [];
  foreach ($products as $p) {
    $sl = (string)$p['slug']; $first = $sl !== '' && !isset($seen[$sl]); $seen[$sl] = 1; $low = [0, 0]; $all = 0;
    if ($first) {
      $q = db()->prepare('SELECT SUM(CASE WHEN ts >= ? THEN 1 ELSE 0 END) n, COUNT(*) a FROM ratings WHERE slug=? AND score<=2'); $q->execute([$from, $sl]); $r = $q->fetch(); $low = [(int)$r['n'], (int)$r['a']];
      $q = db()->prepare('SELECT COUNT(DISTINCT sid) FROM events WHERE slug=?'); $q->execute([$sl]); $all = (int)$q->fetchColumn();
    }
    $g = fn($k, $i) => $rq[(int)$p['id']][$k][$i] ?? 0;
    $rows[] = ['title' => $p['title'], 'opens' => $first ? (int)($p['opens'] ?? 0) : 0, 'opens_all' => $all, 'part' => $g('part', 0), 'defect' => $g('defect', 0), 'help' => $g('help', 0), 'low' => $low[0],
               'all' => ['part' => $g('part', 1), 'defect' => $g('defect', 1), 'help' => $g('help', 1), 'low' => $low[1]]];
  }
  $parts = db()->query("SELECT r.part, p.title product, COUNT(*) n, SUM(r.qty) q FROM requests r JOIN items i ON i.id=r.item_id JOIN products p ON p.id=i.product_id WHERE i.product_id IN ($in) AND COALESCE(r.kind,'')<>'help' GROUP BY r.part, p.id ORDER BY n DESC, q DESC LIMIT 12")->fetchAll();
  return ['rows' => $rows, 'parts' => $parts];
}
function limit(string $what, int $n): bool {
  $t = intdiv(time(), 600); $k = $what . ':' . substr(hash('sha256', $what . date('Y-m-d') . ($_SERVER['REMOTE_ADDR'] ?? '') . data_dir()), 0, 24);
  db()->prepare('INSERT INTO hits(k,t,n) VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN hits.t=excluded.t THEN hits.n+1 ELSE 1 END, t=excluded.t')->execute([$k, $t]);
  if (random_int(1, 200) === 1) db()->prepare('DELETE FROM hits WHERE t<?')->execute([$t - 1]);
  $q = db()->prepare('SELECT n FROM hits WHERE k=?'); $q->execute([$k]); return (int)$q->fetchColumn() <= $n;
}

// Счётчик шагов 3D-инструкции: анонимно, без cookie, sendBeacon с любого адреса.
if ($a === 'track') {
  $b = body(); $slug = preg_replace('/[^a-z0-9-]/', '', strtolower(s($b['slug'] ?? '', 60)));
  $sid = preg_replace('/[^a-z0-9]/', '', strtolower(s($b['sid'] ?? '', 40)));
  $step = (int)($b['step'] ?? -1); $total = (int)($b['total'] ?? 0); $ms = max(0, min(3600000, (int)($b['ms'] ?? 0)));
  if ($slug === '' || $sid === '' || $step < 0 || $total < 1 || $total > 400 || $step > $total || !is_file(dirname(__DIR__) . "/$slug/index.html") || !limit('track', 1500)) { http_response_code(204); exit; }
  db()->prepare('INSERT INTO events(slug,sid,step,total,ms,ts) VALUES(?,?,?,?,?,?)')->execute([$slug, $sid, $step, $total, $ms, now()]);
  http_response_code(204); exit;
}

// Оценка шага и переход к товару из инструкции: тоже анонимно.
if ($a === 'rate' || $a === 'click') {
  $b = body(); $slug = slug_norm($b['slug'] ?? ''); $sid = preg_replace('/[^a-z0-9]/', '', strtolower(s($b['sid'] ?? '', 40))); $step = (int)($b['step'] ?? 0);
  http_response_code(204); if ($slug === '' || $sid === '' || $step < ($a === 'click' ? 0 : 1) || $step > 400 || !is_file(dirname(__DIR__) . "/$slug/index.html") || !limit($a, 300)) exit;
  if ($a === 'rate') {
    $score = (int)($b['score'] ?? 0); if ($score < 1 || $score > 5) exit;
    db()->prepare("INSERT INTO ratings(slug,sid,step,score,comment,ts) VALUES(?,?,?,?,?,?) ON CONFLICT(slug,sid,step) DO UPDATE SET score=excluded.score, comment=CASE WHEN excluded.comment='' THEN ratings.comment ELSE excluded.comment END, ts=excluded.ts")
      ->execute([$slug, $sid, $step, $score, s($b['comment'] ?? '', 300), now()]);
  } else {
    $item = s($b['item'] ?? '', 100); if ($item === '') exit;
    db()->prepare('INSERT INTO clicks(slug,sid,step,item,ts) VALUES(?,?,?,?,?)')->execute([$slug, $sid, $step, $item, now()]);
  }
  exit;
}

// Дальше только с нашего сайта.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$okOrigins = ['https://izi-3d.ru', 'https://www.izi-3d.ru'];
$LOCAL = PHP_SAPI === 'cli-server';
if ($LOCAL) $okOrigins[] = 'http://127.0.0.1:8766';
if ($method === 'POST') {
  if (!in_array($origin, $okOrigins, true) || ($_SERVER['HTTP_X_IZI'] ?? '') !== '1') err('Запрос не с сайта izi', 403);
}
izi_session();

function me(): ?array {
  if (empty($_SESSION['uid'])) return null;
  $q = db()->prepare('SELECT id,role,email,name,company,approved,phone,city,inn,offer_ver FROM users WHERE id=?'); $q->execute([$_SESSION['uid']]);
  $u = $q->fetch(); if (!$u) return null;
  $u['owner'] = $u['role'] === 'admin' && $u['email'] === ADMIN_EMAIL; return $u;
}
function owner(): array { $u = need('admin'); if (!$u['owner']) err('Это может сделать только владелец', 403); return $u; }
// Ссылка для установки пароля. $hours: сколько работает (сама проверка в reset считает час от ts).
function pass_link(int $id, int $hours): string {
  $tk = bin2hex(random_bytes(32)); db()->prepare('INSERT INTO resets(hash,user_id,ts) VALUES(?,?,?)')->execute([hash('sha256', $tk), $id, time() + ($hours - 1) * 3600]);
  return "https://izi-3d.ru/vhod/#reset=$tk";
}
function need(string $role): array {
  $u = me(); if (!$u) err('Войдите в кабинет', 401);
  if ($role !== 'any' && $u['role'] !== $role) err('Нет доступа', 403);
  return $u;
}
function throttle(): void {
  $ip = $_SERVER['REMOTE_ADDR'] ?? ''; $t = time();
  db()->prepare('DELETE FROM attempts WHERE ts < ?')->execute([$t - 900]);
  $q = db()->prepare('SELECT COUNT(*) FROM attempts WHERE ip=?'); $q->execute([$ip]);
  if ((int)$q->fetchColumn() >= 20) err('Слишком много попыток. Попробуйте через 15 минут.', 429);
}
function attempt(): void { db()->prepare('INSERT INTO attempts(ip,ts) VALUES(?,?)')->execute([$_SERVER['REMOTE_ADDR'] ?? '', time()]); }
function login_user(int $id): void { session_regenerate_id(true); $_SESSION['uid'] = $id; }
// Пароль сменили: закрываем вход на остальных устройствах
function drop_sessions(int $id): void {
  foreach (glob(data_dir() . '/sess_*') ?: [] as $f) if (basename($f) !== 'sess_' . session_id() && preg_match('/(^|;)uid\|i:' . $id . ';/', (string)@file_get_contents($f))) @unlink($f);
}
function ensure_admin(): void {
  // хеш пароля в коде не храним: он в базе. Для пустой базы его кладут в izi-data/owner.hash
  $q = db()->prepare('SELECT id FROM users WHERE email=?'); $q->execute([ADMIN_EMAIL]);
  if ($q->fetch()) return;
  $h = trim((string)@file_get_contents(data_dir() . '/owner.hash')); if (!password_get_info($h)['algo']) return;
  db()->prepare("INSERT INTO users(role,email,pass,name,approved,created) VALUES('admin',?,?,'Тина',1,?)")->execute([ADMIN_EMAIL, $h, now()]);
}
function product_by_serial(string $serial): ?array {
  $q = db()->prepare('SELECT p.id,p.title,p.slug,u.company FROM serials s JOIN products p ON p.id=s.product_id LEFT JOIN users u ON u.id=p.brand_id WHERE s.serial=?');
  $q->execute([$serial]); return $q->fetch() ?: null;
}
function serial_norm(string $s): string { return strtoupper(preg_replace('/[^A-Za-z0-9-]/', '', $s)); }

try {
  ensure_admin();
  if (preg_match('/^jobs?(_|$)/', $a)) jobs_api($a, $method);
  if (preg_match('/^docs?(_|$)/', $a)) docs_api($a, $method);
  if (preg_match('/^(cdek|ship)_/', $a)) cdek_api($a, $method);
  switch ($a) {
  case 'me':
    $u = me(); out(['ok' => true, 'user' => $u]);

  case 'register':
    if ($method !== 'POST') err('Только POST', 405);
    throttle(); attempt(); $b = body();
    if (!empty($b['site'])) err('Ошибка');
    $role = $b['role'] ?? ''; if (!in_array($role, ['buyer', 'brand'], true)) err('Выберите, кто вы');
    $email = strtolower(s($b['email'] ?? '', 120)); if (!filter_var($email, FILTER_VALIDATE_EMAIL)) err('Проверьте email');
    $pass = (string)($b['password'] ?? ''); if (mb_strlen($pass) < 8) err('Пароль не короче 8 символов');
    if (empty($b['agree'])) err('Нужно согласие на обработку данных');
    $q = db()->prepare('SELECT id FROM users WHERE email=?'); $q->execute([$email]); if ($q->fetch()) err('Такой email уже зарегистрирован. Войдите.');
    $mailOk = !empty($b['mail_ok']) ? now() : null;
    if ($role === 'brand') {
      $company = s($b['company'] ?? '', 150); if ($company === '') err('Укажите компанию');
      $inn = preg_replace('/\D/', '', (string)($b['inn'] ?? '')); if (!inn_ok($inn)) err('Проверьте ИНН: 10 цифр у компании, 12 у ИП');
      $phone = phone_ok((string)($b['phone'] ?? '')); if (!$phone) err('Проверьте номер телефона');
      if (OFFER !== '' && empty($b['offer'])) err('Нужно согласие с офертой');
      db()->prepare('INSERT INTO users(role,email,pass,name,company,phone,where_sell,note,approved,consent_pd,consent_mail,created,inn,offer_at,offer_ver,offer_ip,consent_ver) VALUES(?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?,?)')
        ->execute(['brand', $email, password_hash($pass, PASSWORD_DEFAULT), s($b['name'] ?? '', 100), $company, $phone, s($b['where'] ?? ''), s($b['products'] ?? '', 500), now(), $mailOk, now(), $inn, OFFER !== '' ? now() : '', OFFER, OFFER !== '' ? ($_SERVER['REMOTE_ADDR'] ?? '') : '', CONSENT]);
      $id = (int)db()->lastInsertId();
      notify("izi: регистрация производителя, $company", "Компания: $company\nИНН: $inn\nИмя: " . s($b['name'] ?? '') . "\nEmail: $email\nТелефон: $phone\nГде продаёт: " . s($b['where'] ?? '') . "\nТовары: " . s($b['products'] ?? '', 500) . "\n\nОдобрить: https://izi-3d.ru/lk/");
    } else {
      $phone = phone_ok((string)($b['phone'] ?? '')); if (!$phone) err('Проверьте номер телефона');
      $city = s($b['city'] ?? '', 80); if (mb_strlen($city) < 2) err('Укажите город');
      db()->prepare('INSERT INTO users(role,email,pass,name,phone,city,approved,consent_pd,consent_mail,created,consent_ver) VALUES(?,?,?,?,?,?,1,?,?,?,?)')
        ->execute(['buyer', $email, password_hash($pass, PASSWORD_DEFAULT), s($b['name'] ?? '', 100), $phone, $city, now(), $mailOk, now(), CONSENT]);
      $id = (int)db()->lastInsertId();
      $serial = serial_norm(s($b['serial'] ?? '', 40)); $pt = s($b['product'] ?? '', 150); $slug = slug_norm($b['slug'] ?? '');
      if ($serial !== '' || $pt !== '') {
        $pid = product_for($serial, $slug);
        item_add($id, $pid, $pt, $serial, $pid ? '' : (instr_title($slug) !== '' ? $slug : ''));
      }
    }
    login_user($id); out(['ok' => true, 'role' => $role]);

  case 'login':
    if ($method !== 'POST') err('Только POST', 405);
    throttle(); $b = body(); $em = strtolower(s($b['email'] ?? '', 120)); $ek = 'e:' . substr(hash('sha256', $em), 0, 24);
    $q = db()->prepare('SELECT COUNT(*) FROM attempts WHERE ip=?'); $q->execute([$ek]); if ((int)$q->fetchColumn() >= 50) err('Слишком много попыток. Попробуйте через 15 минут.', 429);
    $q = db()->prepare('SELECT id,pass,role FROM users WHERE email=?'); $q->execute([$em]);
    $u = $q->fetch();
    if (!$u || !password_verify((string)($b['password'] ?? ''), $u['pass'])) { attempt(); db()->prepare('INSERT INTO attempts(ip,ts) VALUES(?,?)')->execute([$ek, time()]); err('Неверный email или пароль', 401); }
    login_user((int)$u['id']); out(['ok' => true, 'role' => $u['role']]);

  case 'logout':
    if ($method !== 'POST') err('Только POST', 405);
    $_SESSION = []; session_destroy(); out(['ok' => true]);

  case 'password':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('any'); $b = body();
    $q = db()->prepare('SELECT pass FROM users WHERE id=?'); $q->execute([$u['id']]);
    if (!password_verify((string)($b['old'] ?? ''), (string)$q->fetchColumn())) err('Старый пароль не подходит');
    if (mb_strlen((string)($b['new'] ?? '')) < 8) err('Новый пароль не короче 8 символов');
    db()->prepare('UPDATE users SET pass=? WHERE id=?')->execute([password_hash((string)$b['new'], PASSWORD_DEFAULT), $u['id']]); db()->prepare('DELETE FROM resets WHERE user_id=?')->execute([$u['id']]); drop_sessions((int)$u['id']);
    out(['ok' => true]);

  // Забыли пароль: одноразовая ссылка на почту, живёт час. Есть ли такой email в базе, не сообщаем.
  case 'forgot':
    if ($method !== 'POST') err('Только POST', 405);
    throttle(); attempt(); $email = strtolower(s(body()['email'] ?? '', 120)); if (!filter_var($email, FILTER_VALIDATE_EMAIL)) err('Проверьте email');
    db()->prepare('DELETE FROM resets WHERE ts < ?')->execute([time() - 3600]);
    $q = db()->prepare("SELECT id FROM users WHERE email=? AND email<>?"); $q->execute([$email, ADMIN_EMAIL]); $id = (int)$q->fetchColumn();
    $q = db()->prepare('SELECT COUNT(*) FROM resets WHERE user_id=?'); $q->execute([$id]);
    if ($id && (int)$q->fetchColumn() < 3) {
      $link = pass_link($id, 1);
      mail_to($email, 'izi: новый пароль', "Чтобы задать новый пароль для кабинета izi, откройте ссылку:\n\n$link\n\nСсылка работает один час и только один раз. Если вы не просили новый пароль, ничего не делайте: старый продолжит работать.");
    }
    out(['ok' => true]);

  case 'reset':
    if ($method !== 'POST') err('Только POST', 405);
    throttle(); $b = body(); if (mb_strlen((string)($b['password'] ?? '')) < 8) err('Пароль не короче 8 символов');
    $q = db()->prepare("SELECT r.user_id FROM resets r JOIN users u ON u.id=r.user_id WHERE r.hash=? AND r.ts >= ? AND u.email<>?"); $q->execute([hash('sha256', (string)($b['token'] ?? '')), time() - 3600, ADMIN_EMAIL]); $id = (int)$q->fetchColumn();
    if (!$id) { attempt(); err('Ссылка устарела или уже использована. Запросите новую.'); }
    db()->prepare('UPDATE users SET pass=? WHERE id=?')->execute([password_hash((string)$b['password'], PASSWORD_DEFAULT), $id]);
    db()->prepare('DELETE FROM resets WHERE user_id=?')->execute([$id]); drop_sessions($id); login_user($id); out(['ok' => true]);

  case 'check':
    $serial = serial_norm(s($_GET['serial'] ?? '', 40)); if ($serial === '') err('Введите номер');
    $p = product_by_serial($serial);
    out(['ok' => true, 'found' => (bool)$p, 'product' => $p ? $p['title'] : null, 'brand' => $p ? $p['company'] : null]);

  // ---------- покупатель ----------
  case 'buyer':
    $u = need('buyer'); scan_take((int)$u['id']);
    $q = db()->prepare('SELECT i.id,i.product_id pid,i.product_text,i.serial,i.created,i.bought,i.scan,p.title,COALESCE(p.slug,i.slug) slug,p.warranty_m,p.care,p.docs,p.shop,b.company,(SELECT COUNT(*) FROM serials s WHERE s.serial=i.serial AND s.product_id=i.product_id) verified FROM items i LEFT JOIN products p ON p.id=i.product_id LEFT JOIN users b ON b.id=p.brand_id WHERE i.user_id=? ORDER BY i.id DESC');
    $q->execute([$u['id']]); $items = $q->fetchAll(); foreach ($items as &$x) { $x['files'] = $x['pid'] ? docs_live((int)$x['pid']) : []; $x['hold'] = (bool)hold_get((string)$x['slug']); } unset($x);
    $r = db()->prepare('SELECT r.id,r.part,r.qty,r.status,r.created,r.way,r.city,r.addr,r.fio,r.phone,r.track,r.kind,r.note,COALESCE(p.title,i.product_text) product FROM requests r JOIN items i ON i.id=r.item_id LEFT JOIN products p ON p.id=i.product_id WHERE i.user_id=? ORDER BY r.id DESC');
    $r->execute([$u['id']]);
    $c = db()->prepare('SELECT consent_mail FROM users WHERE id=?'); $c->execute([$u['id']]);
    out(['ok' => true, 'user' => $u, 'items' => $items, 'requests' => $r->fetchAll(), 'mail_ok' => (bool)$c->fetchColumn()]);

  case 'add_item':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('buyer'); $b = body();
    $serial = serial_norm(s($b['serial'] ?? '', 40)); $pt = s($b['product'] ?? '', 150);
    $slug = slug_norm($b['slug'] ?? ''); $pid = product_for($serial, $slug); $it = $pid ? '' : instr_title($slug); if ($pt === '') $pt = $it;
    if (!empty($b['qr']) && !$pid && $it === '') err('Такой инструкции в izi нет');
    if (!$pid && $serial === '' && $pt === '') err('Укажите товар или серийный номер');
    $new = item_add((int)$u['id'], $pid, $pt, $serial, $it !== '' ? $slug : '');
    out(['ok' => true, 'found' => (bool)$pid, 'new' => $new]);

  // Инструкцию открыли по QR: вошедшему покупателю сохраняем сразу, остальным после входа.
  case 'scan':
    if ($method !== 'POST') err('Только POST', 405);
    $b = body(); $serial = serial_norm(s($b['serial'] ?? '', 40)); $slug = slug_norm($b['slug'] ?? ''); $pid = product_for($serial, (int)($b['pid'] ?? 0) ? 'id-' . (int)$b['pid'] : $slug);
    $t = $pid ? '' : instr_title($slug); if (!$pid && $t === '') err('Инструкция не найдена', 404);
    $u = me();
    if ($u && $u['role'] === 'buyer') out(['ok' => true, 'state' => 'saved', 'new' => item_add((int)$u['id'], $pid, $t, $serial, $slug, true)]);
    scan_keep($pid, $slug, $serial); out(['ok' => true, 'state' => $u ? 'other' : 'wait']);

  case 'del_item':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('buyer'); $id = (int)(body()['item'] ?? 0);
    $q = db()->prepare('SELECT COUNT(*) FROM requests WHERE item_id=?'); $q->execute([$id]); if ((int)$q->fetchColumn()) err('По этому товару есть заявка, убрать его нельзя');
    db()->prepare('DELETE FROM items WHERE id=? AND user_id=?')->execute([$id, $u['id']]); out(['ok' => true]);

  case 'warranty':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('buyer'); $b = body(); $d = date_ok($b['bought'] ?? ''); if ($d === '') err('Укажите дату покупки');
    db()->prepare('UPDATE items SET bought=?, scan=0 WHERE id=? AND user_id=?')->execute([$d, (int)($b['item'] ?? 0), $u['id']]); out(['ok' => true]);

  case 'request':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('buyer'); $b = body();
    $q = db()->prepare('SELECT i.id, COALESCE(p.title,i.product_text) t, b.email brand_email FROM items i LEFT JOIN products p ON p.id=i.product_id LEFT JOIN users b ON b.id=p.brand_id AND b.role=\'brand\' AND b.approved=1 WHERE i.id=? AND i.user_id=?');
    $q->execute([(int)($b['item'] ?? 0), $u['id']]); $it = $q->fetch(); if (!$it) err('Выберите товар');
    $kind = in_array($b['kind'] ?? '', KINDS_IN, true) ? $b['kind'] : 'part'; $help = $kind === 'help';
    $part = $help ? 'Вопрос по сборке' : s($b['part'] ?? '', 150); if ($part === '') err('Какая деталь нужна?');
    $qty = max(1, min(99, (int)($b['qty'] ?? 1)));
    $way = $help ? '' : (string)($b['way'] ?? ''); if (!$help && !isset(WAYS[$way])) err('Выберите, как получить деталь');
    $city = $help ? '' : s($b['city'] ?? '', 80); if (!$help && mb_strlen($city) < 2) err('Укажите город');
    $addr = $help ? '' : s($b['addr'] ?? '', 200); if (!$help && mb_strlen($addr) < 3) err($way === 'door' ? 'Укажите адрес' : ($way === 'post' ? 'Укажите индекс и адрес' : 'Укажите адрес пункта выдачи'));
    $fio = s($b['fio'] ?? '', 120); if (mb_strlen($fio) < 3) err('Укажите получателя');
    $ph = phone_ok((string)($b['phone'] ?? '')); if (!$ph) err('Проверьте номер телефона'); $note = s($b['note'] ?? '', 300); if ($help && mb_strlen($note) < 5) err('Опишите, что не получается');
    $what = $help ? "Вопрос по сборке: $note" : ($kind === 'defect' ? 'Деталь с браком' : 'Не хватает детали') . ": $part, $qty шт\nПолучение: " . WAYS[$way] . ", $city";
    $point = $way === 'cdek' && preg_match('/^[A-Za-z0-9_-]{2,20}$/', (string)($b['point'] ?? '')) ? (string)$b['point'] : '';
    $q = db()->prepare("SELECT 1 FROM requests WHERE item_id=? AND part=? AND qty=? AND status='new' AND created>?"); $q->execute([$it['id'], $part, $qty, date('c', time() - 60)]); if ($q->fetch()) out(['ok' => true]); // двойное нажатие
    db()->prepare('INSERT INTO requests(item_id,part,qty,way,city,addr,fio,phone,note,point,kind,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')->execute([$it['id'], $part, $qty, $way, $city, $addr, $fio, $ph, $note, $point, $kind, now()]);
    db()->prepare('UPDATE items SET scan=0 WHERE id=?')->execute([$it['id']]);
    // производителю без адреса и телефона покупателя: они только в кабинете
    $bm = (string)($it['brand_email'] ?? '');
    $sub = $help ? 'вопрос по сборке' : ($kind === 'defect' ? 'деталь с браком' : 'заявка на деталь');
    if ($bm !== '') mail_to($bm, str_replace(["\r", "\n"], ' ', "izi: $sub, {$it['t']}"), "Обращение покупателя.\n\nТовар: {$it['t']}\n$what\n\nАдрес и телефон покупателя в кабинете, раздел «Заявки покупателей»:\nhttps://izi-3d.ru/lk/#zayavki\n\n" . ($help ? '' : "После отправки впишите там трек-номер, покупатель увидит его у себя.\n\n") . "Это письмо отправлено автоматически.");
    notify("izi: $sub", "Товар: {$it['t']}\n$what\n\nАдрес и телефон в админке: https://izi-3d.ru/lk/#zayavki\n\n" . ($bm !== '' ? 'Производителю письмо отправлено.' : 'Производителю письмо не ушло: у товара нет действующего кабинета производителя. Она в админке, раздел «Детали». Передайте её сами.'));
    out(['ok' => true]);

  case 'mail_pref':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('buyer'); $on = !empty(body()['on']);
    db()->prepare('UPDATE users SET consent_mail=?, consent_ver=CASE WHEN ? THEN ? ELSE consent_ver END WHERE id=?')->execute([$on ? now() : null, $on ? 1 : 0, CONSENT, $u['id']]); out(['ok' => true]);

  // ---------- производитель ----------
  case 'brand':
    // Производитель видит свои товары, админ видит все вместе с демо.
    $u = need('any'); if ($u['role'] === 'buyer') err('Нет доступа', 403);
    $days = (int)($_GET['days'] ?? 30); if (!in_array($days, [7, 30, 90, 365], true)) $days = 30;
    $from = date('Y-m-d', time() - 86400 * ($days - 1));
    $pending = $u['role'] === 'brand' && !(int)$u['approved'];
    if ($u['role'] === 'admin') $products = db()->query('SELECT id,title,slug FROM products ORDER BY id')->fetchAll();
    else { $q = db()->prepare('SELECT id,title,slug FROM products WHERE brand_id=? ORDER BY id'); $q->execute([$u['id']]); $products = $pending ? [] : $q->fetchAll(); }
    $daily = []; $comments = []; $clicks = []; $seen = [];
    foreach ($products as &$p) {
      $p += ['opens' => 0, 'finished' => 0, 'total_s' => 0, 'steps' => []];
      if ($p['slug'] === '') continue;
      $sl = $p['slug'];
      $e = db()->prepare('SELECT sid, MAX(step) mx, MAX(total) total, MIN(ts) ts, GROUP_CONCAT(DISTINCT step) st FROM events WHERE slug=? AND ts >= ? GROUP BY sid'); $e->execute([$sl, $from]); $rows = $e->fetchAll();
      $p['opens'] = count($rows); $total = 0; foreach ($rows as $r) $total = max($total, (int)$r['total']);
      // считаем открытые шаги, а не самый дальний: кто сразу перешёл в конец, тот не собирал
      foreach ($rows as &$r) { $r['st'] = array_values(array_filter(array_map('intval', explode(',', $r['st'])))); $r['full'] = (int)$r['mx'] >= (int)$r['total'] && count($r['st']) * 2 >= (int)$r['total']; } unset($r);
      $p['finished'] = count(array_filter($rows, fn($r) => $r['full']));
      $first = !isset($seen[$sl]); $seen[$sl] = 1;
      if ($first) foreach ($rows as $r) { $d = substr($r['ts'], 0, 10); $daily[$d] = ($daily[$d] ?? 0) + 1; }
      $reach = array_fill(1, max(1, $total), 0);
      foreach ($rows as $r) foreach ($r['st'] as $i) if ($i <= $total) $reach[$i]++;
      $x = db()->prepare('SELECT step, ms FROM events WHERE slug=? AND ms > 0 AND ms < 1800000 AND ts >= ?'); $x->execute([$sl, $from]); $times = [];
      foreach ($x->fetchAll() as $r) $times[(int)$r['step']][] = (int)$r['ms'];
      $x = db()->prepare('SELECT step, AVG(score) a, COUNT(*) n FROM ratings WHERE slug=? AND ts >= ? GROUP BY step'); $x->execute([$sl, $from]); $rate = [];
      foreach ($x->fetchAll() as $r) $rate[(int)$r['step']] = $r;
      for ($i = 1; $i <= $total; $i++) {
        $m = $times[$i] ?? []; sort($m); $med = (int)round(($m ? $m[intdiv(count($m), 2)] : 0) / 1000); $p['total_s'] += $med;
        $p['steps'][] = ['step' => $i, 'reached' => $reach[$i] ?? 0, 'median_s' => $med, 'score' => isset($rate[$i]) ? round((float)$rate[$i]['a'], 1) : null, 'votes' => (int)($rate[$i]['n'] ?? 0)];
      }
      if (!$first) continue;
      $x = db()->prepare("SELECT step,score,comment,ts FROM ratings WHERE slug=? AND ts >= ? AND comment<>'' ORDER BY ts DESC LIMIT 100"); $x->execute([$sl, $from]);
      foreach ($x->fetchAll() as $r) $comments[] = $r + ['product' => $p['title'], 'slug' => $sl];
      $x = db()->prepare('SELECT item, step, COUNT(*) n FROM clicks WHERE slug=? AND ts >= ? GROUP BY item, step ORDER BY n DESC'); $x->execute([$sl, $from]);
      foreach ($x->fetchAll() as $r) $clicks[] = $r + ['product' => $p['title']];
    }
    unset($p); usort($comments, fn($x, $y) => strcmp($y['ts'], $x['ts']));
    $ids = array_column($products, 'id') ?: [0]; $in = implode(',', array_map('intval', $ids));
    $buyers = db()->query("SELECT u.email, u.name, u.phone, u.city, p.title product, i.serial, i.created, i.bought, p.warranty_m, u.consent_mail FROM items i JOIN users u ON u.id=i.user_id JOIN products p ON p.id=i.product_id WHERE i.scan=0 AND i.product_id IN ($in) ORDER BY i.id DESC LIMIT 5000")->fetchAll();
    foreach ($buyers as &$x) { $x['mail_ok'] = (bool)$x['consent_mail']; unset($x['consent_mail']); } unset($x);
    $reqs = db()->query("SELECT r.id,r.part,r.qty,r.status,r.created,r.way,r.addr,r.fio,r.note,r.track,r.kind,r.point,CASE WHEN r.cdek_uuid<>'' THEN 1 ELSE 0 END cdek,p.title product,u.email,CASE WHEN r.phone<>'' THEN r.phone ELSE u.phone END phone,CASE WHEN r.city<>'' THEN r.city ELSE u.city END city FROM requests r JOIN items i ON i.id=r.item_id JOIN products p ON p.id=i.product_id JOIN users u ON u.id=i.user_id WHERE i.product_id IN ($in) ORDER BY r.id DESC LIMIT 3000")->fetchAll();
    $serials = db()->query("SELECT COUNT(*) FROM serials WHERE product_id IN ($in)")->fetchColumn();
    // подозрительные номера: нет в базе или зарегистрирован больше одного раза
    $auth = db()->query("SELECT i.serial, i.created, u.city, p.title product, 'unknown' kind FROM items i JOIN users u ON u.id=i.user_id JOIN products p ON p.id=i.product_id WHERE i.scan=0 AND i.product_id IN ($in) AND i.serial<>'' AND NOT EXISTS(SELECT 1 FROM serials s WHERE s.serial=i.serial AND s.product_id=i.product_id)
      UNION ALL SELECT i.serial, MAX(i.created), '', p.title, 'repeat' FROM items i JOIN products p ON p.id=i.product_id WHERE i.scan=0 AND i.product_id IN ($in) AND i.serial<>'' GROUP BY i.serial, i.product_id HAVING COUNT(DISTINCT i.user_id) > 1")->fetchAll();
    ksort($daily); $holds = []; foreach ($products as $x) if ($h = hold_get((string)$x['slug'])) $holds[] = ['title' => $x['title'], 'note' => $h['note'], 'ts' => $h['ts']];
    out(['ok' => true, 'user' => $u, 'holds' => $holds, 'pending' => $pending, 'days' => $days, 'from' => $from, 'offer' => OFFER, 'appeals' => appeals($products, $from), 'ship' => $u['role'] === 'brand' && !$pending ? cdek_public(cdek_ship((int)$u['id'])) : null, 'products' => $products, 'daily' => (object)$daily, 'buyers' => $buyers, 'requests' => $reqs, 'serials' => (int)$serials, 'comments' => $comments, 'clicks' => $clicks, 'auth' => $auth]);

  case 'company':
    // Дозаполнение для тех, кто зарегистрировался до появления ИНН и оферты.
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('brand'); $b = body(); $inn = preg_replace('/\D/', '', (string)($b['inn'] ?? '')); if (!inn_ok($inn)) err('Проверьте ИНН: 10 цифр у компании, 12 у ИП');
    if (OFFER !== '' && empty($b['offer'])) err('Нужно согласие с офертой');
    if ((int)$u['approved'] && (string)$u['inn'] !== '' && $u['inn'] !== $inn) err('ИНН открытого кабинета меняем мы. Напишите нам.');
    db()->prepare('UPDATE users SET inn=?, offer_at=?, offer_ver=?, offer_ip=? WHERE id=?')->execute([$inn, OFFER !== '' ? now() : '', OFFER, OFFER !== '' ? ($_SERVER['REMOTE_ADDR'] ?? '') : '', $u['id']]); out(['ok' => true]);

  case 'req_status':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('any'); if ($u['role'] !== 'admin' && ($u['role'] !== 'brand' || !(int)$u['approved'])) err('Кабинет ещё не открыт', 403); $b = body();
    $st = in_array($b['status'] ?? '', ['new', 'sent', 'done'], true) ? $b['status'] : 'sent';
    $own = 'id=? AND item_id IN (SELECT i.id FROM items i LEFT JOIN products p ON p.id=i.product_id WHERE p.brand_id=? OR ?)';
    if (isset($b['track'])) { $q = db()->prepare("UPDATE requests SET track=?, status=CASE WHEN status='new' AND ?<>'' THEN 'sent' ELSE status END WHERE $own"); $tk = s($b['track'], 40); $q->execute([$tk, $tk, (int)($b['id'] ?? 0), $u['id'], $u['role'] === 'admin' ? 1 : 0]); out(['ok' => true]); }
    $q = db()->prepare('UPDATE requests SET status=? WHERE id=? AND item_id IN (SELECT i.id FROM items i LEFT JOIN products p ON p.id=i.product_id WHERE p.brand_id=? OR ?)');
    $q->execute([$st, (int)($b['id'] ?? 0), $u['id'], $u['role'] === 'admin' ? 1 : 0]); out(['ok' => true]);

  case 'export':
    $u = need('brand'); if (!(int)$u['approved']) err('Кабинет ещё не открыт', 403); journal($u, 'Выгрузка покупателей в CSV');
    header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="izi-pokupateli.csv"');
    $q = db()->prepare('SELECT u.email, u.phone, u.city, p.title, i.serial, i.created, i.bought, CASE WHEN u.consent_mail IS NULL THEN "нет" ELSE "да" END FROM items i JOIN users u ON u.id=i.user_id JOIN products p ON p.id=i.product_id WHERE i.scan=0 AND p.brand_id=?');
    $q->execute([$u['id']]); $f = fopen('php://output', 'w'); fwrite($f, "\xEF\xBB\xBF");
    fputcsv($f, ['email', 'телефон', 'город', 'товар', 'серийный номер', 'дата регистрации', 'дата покупки', 'согласие на рассылки'], ';');
    foreach ($q->fetchAll(PDO::FETCH_NUM) as $row) fputcsv($f, array_map(fn($c) => preg_match('/^[=+\-@]\D/', (string)$c) ? "'" . $c : $c, $row), ';'); exit;

  // ---------- админ ----------
  case 'admin':
    need('admin');
    $brands = db()->query("SELECT id,email,name,company,phone,where_sell,note,approved,created,inn,offer_at,offer_ver FROM users WHERE role='brand' ORDER BY approved, id DESC")->fetchAll();
    $products = db()->query("SELECT p.id,p.title,p.slug,p.brand_id,p.warranty_m,p.care,p.docs,p.shop,u.company,(SELECT COUNT(*) FROM serials s WHERE s.product_id=p.id) serials FROM products p LEFT JOIN users u ON u.id=p.brand_id ORDER BY p.id DESC")->fetchAll();
    $counts = db()->query("SELECT (SELECT COUNT(*) FROM users WHERE role='buyer') buyers, (SELECT COUNT(*) FROM requests) requests, (SELECT COUNT(DISTINCT sid) FROM events) opens")->fetch();
    $buyers = db()->query("SELECT id,email,name,phone,city,created,(SELECT COUNT(*) FROM items i WHERE i.user_id=users.id) items FROM users WHERE role='buyer' ORDER BY id DESC LIMIT 3000")->fetchAll();
    $leads = leads_all();
    $instr = []; foreach (glob(dirname(__DIR__) . '/*/index.html') ?: [] as $f) { $sl = basename(dirname($f)); if (($t = instr_title($sl)) !== '') $instr[] = ['slug' => $sl, 'title' => $t]; }
    // заявки, которые не попадают ни в один открытый кабинет производителя: отвечаем на них мы
    $free = db()->query("SELECT r.id,r.part,r.qty,r.status,r.created,r.way,r.addr,r.fio,r.note,r.track,COALESCE(p.title,i.product_text) product,i.serial,u.email,CASE WHEN r.phone<>'' THEN r.phone ELSE u.phone END phone,CASE WHEN r.city<>'' THEN r.city ELSE u.city END city FROM requests r JOIN items i ON i.id=r.item_id JOIN users u ON u.id=i.user_id LEFT JOIN products p ON p.id=i.product_id LEFT JOIN users b ON b.id=p.brand_id AND b.role='brand' AND b.approved=1 WHERE b.id IS NULL ORDER BY r.id DESC LIMIT 1000")->fetchAll();
    out(['ok' => true, 'user' => me(), 'brands' => $brands, 'products' => $products, 'counts' => $counts, 'buyers' => $buyers, 'leads' => $leads, 'free' => $free, 'instr' => $instr, 'holds' => db()->query('SELECT * FROM holds ORDER BY ts DESC')->fetchAll()]);

  // Снять инструкцию с публикации или вернуть. Может любой из команды: при опасной ошибке ждать владельца нельзя.
  case 'hold':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('admin'); $b = body(); $slug = slug_norm($b['slug'] ?? ''); $on = !empty($b['on']); $was = hold_get($slug); $t = instr_title($slug);
    if ($on) {
      if ($t === '') err('Выберите инструкцию'); $note = s($b['note'] ?? '', 300); if (mb_strlen($note) < 5) err('Напишите, что не так: это увидит покупатель');
      db()->prepare('INSERT INTO holds(slug,note,who,ts) VALUES(?,?,?,?) ON CONFLICT(slug) DO UPDATE SET note=excluded.note')->execute([$slug, $note, $u['name'] ?: $u['email'], now()]);
    } else { if (!$was) err('Инструкция уже опубликована'); db()->prepare('DELETE FROM holds WHERE slug=?')->execute([$slug]); }
    $ok = hold_sync(); $t = $t ?: $slug; journal($u, ($on ? ($was ? 'Изменена причина снятия' : 'Снята инструкция') : 'Возвращена инструкция') . " «{$t}»" . ($on ? ": $note" : ''));
    if ($on !== (bool)$was) {
      $q = db()->prepare("SELECT DISTINCT b.email FROM products p JOIN users b ON b.id=p.brand_id WHERE p.slug=? AND b.role='brand' AND b.approved=1"); $q->execute([$slug]);
      foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $to) mail_to($to, $on ? "izi: инструкция «{$t}» временно снята" : "izi: инструкция «{$t}» снова открыта", $on ? "В инструкции «{$t}» нашли ошибку, поэтому мы временно закрыли её для покупателей.\n\nЧто не так: $note\n\nПо QR-коду с коробки покупатель видит просьбу остановиться. Сам код менять не нужно: когда исправим, он снова откроет инструкцию.\n\nКабинет: https://izi-3d.ru/lk/" : "Ошибку исправили, инструкция «{$t}» снова открывается по QR-коду.\n\nКабинет: https://izi-3d.ru/lk/");
      notify($on ? "izi: снята инструкция «{$t}»" : "izi: возвращена инструкция «{$t}»", ($on ? "Что не так: $note\n\n" : '') . 'Кто: ' . ($u['name'] ?: $u['email']) . "\n\nhttps://izi-3d.ru/lk/");
    }
    out(['ok' => true, 'files' => $ok]);

  case 'lead_done':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('admin'); $b = body(); $k = s($b['k'] ?? '', 32); if (!in_array($k, array_column(leads_all(1000), 'k'), true)) err('Не найдено', 404);
    $on = !empty($b['on']); db()->prepare("INSERT INTO lead_state(k,done,who) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET done=excluded.done, who=excluded.who")->execute([$k, $on ? now() : '', $on ? ($u['name'] ?: $u['email']) : '']);
    out(['ok' => true]);

  // Планировщик дёргает раз в 15 минут. Одно повторное письмо на заявку, без ответа дольше 2 часов, с 9 до 21 по Москве.
  case 'remind':
    date_default_timezone_set('Europe/Moscow'); $h = $LOCAL && isset($_GET['h']) ? (int)$_GET['h'] : (int)date('G'); $n = 0;
    if ($h >= 9 && $h < 21) foreach (leads_all() as $l) {
      $age = time() - (int)strtotime($l['ts']); if ($l['kind'] === 'Похоже на бота' || $l['done'] !== '' || $l['reminded'] !== '' || $age < 7200 || $age > 3 * 86400) continue;
      $q = db()->prepare("INSERT INTO lead_state(k,reminded) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET reminded=excluded.reminded WHERE lead_state.reminded=''"); $q->execute([$l['k'], now()]);
      if (!$q->rowCount()) continue;
      notify('izi: ждёт ответа, ' . ($l['name'] ?: $l['company']), "Заявке больше двух часов, отметки об ответе нет.\n\nИмя: {$l['name']}\nКонтакт: {$l['contact']}\nКто: " . ($l['who'] ?: $l['company']) . "\nТовар: {$l['product']}\n\nОтветили? Отметьте в админке: https://izi-3d.ru/lk/#leads"); $n++;
    }
    hold_sync(); out(['ok' => true, 'sent' => $n, 'backup' => backup_daily()]);

  // ---------- копия базы ----------
  case 'backup':
    owner(); $f = backup_list()[0] ?? ''; if ($f === '') err('Копии пока нет', 404);
    header('Content-Type: application/octet-stream'); header('Content-Disposition: attachment; filename="' . basename($f) . '"'); header('Content-Length: ' . filesize($f)); header('Cache-Control: no-store');
    while (ob_get_level()) ob_end_clean(); readfile($f); exit;

  // ---------- команда ----------
  case 'team':
    $u = need('admin'); $q = db()->prepare("SELECT id,name,email,mute,pass<>'' ready,email=? owner FROM users WHERE role='admin' ORDER BY owner DESC, id"); $q->execute([ADMIN_EMAIL]);
    out(['ok' => true, 'me' => $u['id'], 'owner' => $u['owner'], 'team' => $q->fetchAll(), 'journal' => $u['owner'] ? db()->query('SELECT ts,who,act FROM journal ORDER BY id DESC LIMIT 50')->fetchAll() : [], 'backup' => $u['owner'] ? ['n' => count($l = backup_list()), 'at' => $l ? date('c', filemtime($l[0])) : '', 'kb' => $l ? (int)ceil(filesize($l[0]) / 1024) : 0, 'err' => (string)@file_get_contents(data_dir() . '/.backup-err')] : null]);

  case 'team_add':
    if ($method !== 'POST') err('Только POST', 405);
    $o = owner(); $b = body(); $email = strtolower(s($b['email'] ?? '', 120)); $name = s($b['name'] ?? '', 60);
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) err('Проверьте email'); if ($email === ADMIN_EMAIL) err('Это ваш адрес');
    $q = db()->prepare('SELECT id,role FROM users WHERE email=?'); $q->execute([$email]); $x = $q->fetch();
    if ($x && $x['role'] === 'brand') err('На эту почту открыт кабинет производителя. Укажите другую.');
    if ($x && $x['role'] === 'buyer' && empty($b['force'])) out(['ok' => false, 'buyer' => true, 'error' => 'На эту почту открыт кабинет покупателя.']);
    if ($x) { $id = (int)$x['id']; if ($x['role'] === 'buyer') db()->prepare("UPDATE users SET role='admin',approved=1,name=?,pass='' WHERE id=?")->execute([$name, $id]); drop_sessions($id); }
    else { if ($name === '') err('Напишите имя'); db()->prepare("INSERT INTO users(role,email,pass,name,approved,created) VALUES('admin',?,'',?,1,?)")->execute([$email, $name, now()]); $id = (int)db()->lastInsertId(); }
    db()->prepare('DELETE FROM resets WHERE user_id=?')->execute([$id]); journal($o, "Приглашение в команду: $email");
    mail_to($email, 'izi: ваш вход в админку', "Вас добавили в команду izi. Задайте пароль по ссылке, и админка сразу откроется:\n\n" . pass_link($id, 72) . "\n\nСсылка работает три дня и один раз. Потом входите на https://izi-3d.ru/vhod/ с этой почтой.");
    out(['ok' => true]);

  case 'team_mute':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('admin'); $b = body(); $id = (int)($b['id'] ?? 0); if (!$u['owner'] && $id !== (int)$u['id']) err('Это может сделать только владелец', 403);
    db()->prepare("UPDATE users SET mute=? WHERE id=? AND role='admin'")->execute([empty($b['on']) ? 1 : 0, $id]); out(['ok' => true]);

  case 'team_del':
    if ($method !== 'POST') err('Только POST', 405);
    $o = owner(); $id = (int)(body()['id'] ?? 0); $q = db()->prepare("SELECT email FROM users WHERE id=? AND role='admin' AND email<>?"); $q->execute([$id, ADMIN_EMAIL]); $em = (string)$q->fetchColumn(); if ($em === '') err('Не найдено', 404); drop_sessions($id); journal($o, "Убрали из команды: $em");
    db()->prepare('DELETE FROM resets WHERE user_id=?')->execute([$id]);
    // раньше был покупателем с товарами: возвращаем кабинет покупателя, а не удаляем
    $q = db()->prepare('SELECT 1 FROM items WHERE user_id=?'); $q->execute([$id]);
    db()->prepare($q->fetch() ? "UPDATE users SET role='buyer' WHERE id=?" : 'DELETE FROM users WHERE id=?')->execute([$id]); out(['ok' => true]);

  case 'approve':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('admin'); $b = body(); journal($u, (!empty($b['on']) ? 'Открыт' : 'Закрыт') . ' кабинет производителя №' . (int)($b['id'] ?? 0));
    db()->prepare("UPDATE users SET approved=? WHERE id=? AND role='brand'")->execute([!empty($b['on']) ? 1 : 0, (int)($b['id'] ?? 0)]); out(['ok' => true]);

  case 'product':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('admin'); $b = body();
    $title = s($b['title'] ?? '', 150); if ($title === '') err('Название товара');
    $slug = preg_replace('/[^a-z0-9-]/', '', strtolower(s($b['slug'] ?? '', 60)));
    $ml = fn($k) => mb_substr(trim(str_replace("\r", '', (string)($b[$k] ?? ''))), 0, 2000);
    $v = [(int)($b['brand'] ?? 0) ?: null, $slug, $title, max(0, min(240, (int)($b['warranty_m'] ?? 0))), $ml('care'), $ml('docs'), $ml('shop')];
    if ((int)($b['id'] ?? 0)) {
      $q = db()->prepare('SELECT p.brand_id, (SELECT COUNT(*) FROM items i WHERE i.product_id=p.id AND i.scan=0) n, (SELECT COUNT(*) FROM requests r JOIN items i ON i.id=r.item_id WHERE i.product_id=p.id) r, (SELECT COUNT(*) FROM jobs j WHERE j.product_id=p.id) j FROM products p WHERE p.id=?'); $q->execute([(int)$b['id']]); $o = $q->fetch(); if (!$o) err('Товар не найден', 404);
      if ((int)$o['brand_id'] !== (int)$v[0]) {
        // чужому производителю покупателей не передаём: вместе с товаром к нему перешли бы их контакты и заявки
        if ((int)$o['brand_id'] && ((int)$o['n'] || (int)$o['r'] || (int)$o['j'])) err("Производителя сменить нельзя: у товара есть покупатели ({$o['n']}), заявки ({$o['r']}) или инструкции ({$o['j']}). Заведите для нового производителя отдельный товар.");
        if (!(int)$o['brand_id'] && ((int)$o['n'] || (int)$o['r']) && empty($b['force'])) out(['ok' => false, 'confirm' => "Производитель увидит контакты покупателей этого товара ({$o['n']}) и их заявки ({$o['r']}). Подключить?", 'error' => 'Производителя не подключили.']);
        journal($u, "Товар «{$title}»: производитель №" . (int)$o['brand_id'] . ' → №' . (int)$v[0]);
      }
      db()->prepare('UPDATE products SET brand_id=?,slug=?,title=?,warranty_m=?,care=?,docs=?,shop=? WHERE id=?')->execute([...$v, (int)$b['id']]);
      db()->prepare('UPDATE jobs SET title=? WHERE product_id=?')->execute([$title, (int)$b['id']]); // инструкция называется так же, как товар
    }
    else db()->prepare('INSERT INTO products(brand_id,slug,title,warranty_m,care,docs,shop,created) VALUES(?,?,?,?,?,?,?,?)')->execute([...$v, now()]);
    out(['ok' => true]);

  case 'serials':
    if ($method !== 'POST') err('Только POST', 405);
    need('admin'); $b = body(); $pid = (int)($b['product'] ?? 0);
    $list = array_unique(array_filter(array_map('serial_norm', preg_split('/[\s,;]+/', (string)($b['list'] ?? '')))));
    if (!$pid || !$list) err('Товар и номера');
    $q = db()->prepare('INSERT OR IGNORE INTO serials(serial,product_id,created) VALUES(?,?,?)'); $n = 0;
    foreach (array_slice($list, 0, 20000) as $x) { $q->execute([$x, $pid, now()]); $n += $q->rowCount(); }
    $q = db()->prepare('SELECT 1 FROM serials WHERE serial=? AND product_id<>?'); $busy = []; foreach (array_slice($list, 0, 20000) as $x) { $q->execute([$x, $pid]); if ($q->fetchColumn()) $busy[] = $x; $q->closeCursor(); }
    db()->prepare('UPDATE items SET product_id=? WHERE product_id IS NULL AND serial IN (SELECT serial FROM serials WHERE product_id=?)')->execute([$pid, $pid]);
    out(['ok' => true, 'added' => $n, 'busy' => count($busy), 'sample' => array_slice($busy, 0, 5), 'left' => max(0, count($list) - 20000)]);

  case 'del_user':
    if ($method !== 'POST') err('Только POST', 405);
    $o = owner(); $id = (int)(body()['id'] ?? 0); $pdo = db();
    $q = $pdo->prepare('SELECT role,email FROM users WHERE id=?'); $q->execute([$id]); $x = $q->fetch(); if (!$x) err('Не найдено', 404); if ($x['role'] === 'admin') err('Человека из команды сначала уберите в разделе «Команда»');
    $pdo->beginTransaction(); $q = $pdo->prepare('SELECT id FROM jobs WHERE brand_id=?'); $q->execute([$id]); $jobs = $q->fetchAll(PDO::FETCH_COLUMN); foreach ($jobs as $j) job_wipe((int)$j);
    $pdo->prepare('DELETE FROM requests WHERE item_id IN (SELECT id FROM items WHERE user_id=?)')->execute([$id]);
    $pdo->prepare('DELETE FROM resets WHERE user_id=?')->execute([$id]);
    $pdo->prepare('DELETE FROM items WHERE user_id=?')->execute([$id]);
    $pdo->prepare('UPDATE products SET brand_id=NULL WHERE brand_id=?')->execute([$id]);
    $pdo->prepare("DELETE FROM users WHERE id=? AND role<>'admin'")->execute([$id]);
    journal($o, 'Удалён кабинет: ' . $x['email']); $pdo->commit(); foreach ($jobs as $j) job_unlink((int)$j); drop_sessions($id); out(['ok' => true]);

  default:
    err('Неизвестное действие', 404);
  }
} catch (Throwable $e) {
  try { if (db()->inTransaction()) db()->rollBack(); } catch (Throwable $x) {}
  error_log('izi api: ' . $e->getMessage());
  err('Ошибка на сервере. Попробуйте ещё раз.', 500);
}
