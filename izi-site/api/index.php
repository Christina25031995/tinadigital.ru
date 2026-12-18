<?php
// izi: кабинеты покупателя и производителя. Один файл, SQLite, сессии PHP.
// База лежит вне папки сайта (или в api/data с запретом доступа), в репозиторий не попадает.
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

const ADMIN_EMAIL = 'belovachristina@mail.ru';
// bcrypt-хеш пароля админа (сам пароль в репозитории не хранится)
const ADMIN_HASH = '$2y$12$BXoaupdV.iY7Zab7N48QweUDDoyPX/k2qkhf2/v0ypiBtQny.for.';
const NOTIFY = 'belovachristina@mail.ru';

function out($d, int $code = 200) { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function err(string $m, int $code = 400) { out(['ok' => false, 'error' => $m], $code); }

function data_dir(): string {
  if (getenv('IZI_DATA')) return getenv('IZI_DATA');
  $up = dirname($_SERVER['DOCUMENT_ROOT'] ?: dirname(__DIR__));
  $d = $up . '/izi-data';
  if ((is_dir($d) || @mkdir($d, 0700)) && is_writable($d)) return $d;
  $d = __DIR__ . '/data';
  if (!is_dir($d)) { @mkdir($d, 0700); }
  if (!file_exists("$d/.htaccess")) @file_put_contents("$d/.htaccess", "Require all denied\nDeny from all\n");
  return $d;
}
function db(): PDO {
  static $p = null; if ($p) return $p;
  $p = new PDO('sqlite:' . data_dir() . '/izi.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
  $p->exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  $p->exec("CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, role TEXT NOT NULL, email TEXT UNIQUE NOT NULL, pass TEXT NOT NULL,
      name TEXT DEFAULT '', company TEXT DEFAULT '', phone TEXT DEFAULT '', where_sell TEXT DEFAULT '', note TEXT DEFAULT '',
      approved INTEGER DEFAULT 0, consent_pd TEXT, consent_mail TEXT, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, brand_id INTEGER REFERENCES users(id), slug TEXT DEFAULT '', title TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS serials(serial TEXT PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), product_id INTEGER REFERENCES products(id),
      product_text TEXT DEFAULT '', serial TEXT DEFAULT '', created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id), part TEXT NOT NULL, qty INTEGER DEFAULT 1,
      status TEXT DEFAULT 'new', created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, slug TEXT NOT NULL, sid TEXT NOT NULL, step INTEGER NOT NULL, total INTEGER NOT NULL, ms INTEGER DEFAULT 0, ts TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS ev_slug ON events(slug, sid);
    CREATE TABLE IF NOT EXISTS attempts(ip TEXT NOT NULL, ts INTEGER NOT NULL);");
  return $p;
}
function now(): string { return date('c'); }
function s($v, int $n = 200): string { return mb_substr(trim(str_replace(["\r", "\n", "\t"], ' ', (string)($v ?? ''))), 0, $n); }
function body(): array {
  static $b = null; if ($b !== null) return $b;
  $raw = file_get_contents('php://input') ?: '';
  $b = json_decode($raw, true); if (!is_array($b)) $b = $_POST;
  return $b;
}
function mask(string $e): string { $p = strpos($e, '@'); return $p === false ? $e : mb_substr($e, 0, 1) . '***' . substr($e, $p); }
function notify(string $subj, string $text): void {
  $host = 'izi-3d.ru';
  @mail(NOTIFY, '=?UTF-8?B?' . base64_encode($subj) . '?=', $text, "From: izi <noreply@$host>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit", "-fnoreply@$host");
}

$a = $_GET['a'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

// Счётчик шагов 3D-инструкции: анонимно, без cookie, sendBeacon с любого адреса.
if ($a === 'track') {
  $b = body(); $slug = preg_replace('/[^a-z0-9-]/', '', strtolower(s($b['slug'] ?? '', 60)));
  $sid = preg_replace('/[^a-z0-9]/', '', strtolower(s($b['sid'] ?? '', 40)));
  $step = (int)($b['step'] ?? -1); $total = (int)($b['total'] ?? 0); $ms = max(0, min(3600000, (int)($b['ms'] ?? 0)));
  if ($slug === '' || $sid === '' || $step < 0 || $total < 1 || $total > 400 || $step > $total) { http_response_code(204); exit; }
  db()->prepare('INSERT INTO events(slug,sid,step,total,ms,ts) VALUES(?,?,?,?,?,?)')->execute([$slug, $sid, $step, $total, $ms, now()]);
  http_response_code(204); exit;
}

// Дальше только с нашего сайта.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$okOrigins = ['https://izi-3d.ru', 'https://www.izi-3d.ru'];
$LOCAL = PHP_SAPI === 'cli-server';
if ($LOCAL) $okOrigins[] = 'http://127.0.0.1:8766';
if ($method === 'POST') {
  if (!in_array($origin, $okOrigins, true) || ($_SERVER['HTTP_X_IZI'] ?? '') !== '1') err('Запрос не с сайта izi', 403);
}
session_name('izi_s');
session_set_cookie_params(['lifetime' => 60 * 60 * 24 * 30, 'path' => '/', 'secure' => !$LOCAL, 'httponly' => true, 'samesite' => 'Lax']);
ini_set('session.save_path', data_dir()); ini_set('session.gc_maxlifetime', (string)(60 * 60 * 24 * 30));
session_start();

function me(): ?array {
  if (empty($_SESSION['uid'])) return null;
  $q = db()->prepare('SELECT id,role,email,name,company,approved FROM users WHERE id=?'); $q->execute([$_SESSION['uid']]);
  return $q->fetch() ?: null;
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
function ensure_admin(): void {
  if (ADMIN_HASH === '__ADMIN_HASH__') return;
  $q = db()->prepare('SELECT id FROM users WHERE email=?'); $q->execute([ADMIN_EMAIL]);
  if (!$q->fetch()) db()->prepare("INSERT INTO users(role,email,pass,name,approved,created) VALUES('admin',?,?,'Тина',1,?)")->execute([ADMIN_EMAIL, ADMIN_HASH, now()]);
}
function product_by_serial(string $serial): ?array {
  $q = db()->prepare('SELECT p.id,p.title,p.slug,u.company FROM serials s JOIN products p ON p.id=s.product_id LEFT JOIN users u ON u.id=p.brand_id WHERE s.serial=?');
  $q->execute([$serial]); return $q->fetch() ?: null;
}
function serial_norm(string $s): string { return strtoupper(preg_replace('/[^A-Za-z0-9-]/', '', $s)); }

try {
  ensure_admin();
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
      db()->prepare('INSERT INTO users(role,email,pass,name,company,phone,where_sell,note,approved,consent_pd,consent_mail,created) VALUES(?,?,?,?,?,?,?,?,0,?,?,?)')
        ->execute(['brand', $email, password_hash($pass, PASSWORD_DEFAULT), s($b['name'] ?? '', 100), $company, s($b['phone'] ?? '', 40), s($b['where'] ?? ''), s($b['products'] ?? '', 500), now(), $mailOk, now()]);
      $id = (int)db()->lastInsertId();
      notify("izi: регистрация производителя, $company", "Компания: $company\nИмя: " . s($b['name'] ?? '') . "\nEmail: $email\nТелефон: " . s($b['phone'] ?? '') . "\nГде продаёт: " . s($b['where'] ?? '') . "\nТовары: " . s($b['products'] ?? '', 500) . "\n\nОдобрить: https://izi-3d.ru/lk/");
    } else {
      db()->prepare('INSERT INTO users(role,email,pass,approved,consent_pd,consent_mail,created) VALUES(?,?,?,1,?,?,?)')
        ->execute(['buyer', $email, password_hash($pass, PASSWORD_DEFAULT), now(), $mailOk, now()]);
      $id = (int)db()->lastInsertId();
      $serial = serial_norm(s($b['serial'] ?? '', 40)); $pt = s($b['product'] ?? '', 150);
      if ($serial !== '' || $pt !== '') {
        $p = $serial !== '' ? product_by_serial($serial) : null;
        db()->prepare('INSERT INTO items(user_id,product_id,product_text,serial,created) VALUES(?,?,?,?,?)')->execute([$id, $p['id'] ?? null, $pt, $serial, now()]);
      }
    }
    login_user($id); out(['ok' => true, 'role' => $role]);

  case 'login':
    if ($method !== 'POST') err('Только POST', 405);
    throttle(); $b = body();
    $q = db()->prepare('SELECT id,pass,role FROM users WHERE email=?'); $q->execute([strtolower(s($b['email'] ?? '', 120))]);
    $u = $q->fetch();
    if (!$u || !password_verify((string)($b['password'] ?? ''), $u['pass'])) { attempt(); err('Неверный email или пароль', 401); }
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
    db()->prepare('UPDATE users SET pass=? WHERE id=?')->execute([password_hash((string)$b['new'], PASSWORD_DEFAULT), $u['id']]);
    out(['ok' => true]);

  case 'check':
    $serial = serial_norm(s($_GET['serial'] ?? '', 40)); if ($serial === '') err('Введите номер');
    $p = product_by_serial($serial);
    out(['ok' => true, 'found' => (bool)$p, 'product' => $p ? $p['title'] : null, 'brand' => $p ? $p['company'] : null]);

  // ---------- покупатель ----------
  case 'buyer':
    $u = need('buyer');
    $q = db()->prepare('SELECT i.id,i.product_text,i.serial,i.created,p.title,p.slug,b.company FROM items i LEFT JOIN products p ON p.id=i.product_id LEFT JOIN users b ON b.id=p.brand_id WHERE i.user_id=? ORDER BY i.id DESC');
    $q->execute([$u['id']]); $items = $q->fetchAll();
    $r = db()->prepare('SELECT r.id,r.part,r.qty,r.status,r.created,COALESCE(p.title,i.product_text) product FROM requests r JOIN items i ON i.id=r.item_id LEFT JOIN products p ON p.id=i.product_id WHERE i.user_id=? ORDER BY r.id DESC');
    $r->execute([$u['id']]);
    $c = db()->prepare('SELECT consent_mail FROM users WHERE id=?'); $c->execute([$u['id']]);
    out(['ok' => true, 'user' => $u, 'items' => $items, 'requests' => $r->fetchAll(), 'mail_ok' => (bool)$c->fetchColumn()]);

  case 'add_item':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('buyer'); $b = body();
    $serial = serial_norm(s($b['serial'] ?? '', 40)); $pt = s($b['product'] ?? '', 150);
    if ($serial === '' && $pt === '') err('Укажите товар или серийный номер');
    $p = $serial !== '' ? product_by_serial($serial) : null;
    db()->prepare('INSERT INTO items(user_id,product_id,product_text,serial,created) VALUES(?,?,?,?,?)')->execute([$u['id'], $p['id'] ?? null, $pt, $serial, now()]);
    out(['ok' => true, 'found' => (bool)$p]);

  case 'request':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('buyer'); $b = body();
    $q = db()->prepare('SELECT i.id, COALESCE(p.title,i.product_text) t FROM items i LEFT JOIN products p ON p.id=i.product_id WHERE i.id=? AND i.user_id=?');
    $q->execute([(int)($b['item'] ?? 0), $u['id']]); $it = $q->fetch(); if (!$it) err('Выберите товар');
    $part = s($b['part'] ?? '', 150); if ($part === '') err('Какая деталь нужна?');
    $qty = max(1, min(99, (int)($b['qty'] ?? 1)));
    db()->prepare('INSERT INTO requests(item_id,part,qty,created) VALUES(?,?,?,?)')->execute([$it['id'], $part, $qty, now()]);
    notify('izi: заявка на деталь', "Товар: {$it['t']}\nДеталь: $part × $qty\nПокупатель: {$u['email']}");
    out(['ok' => true]);

  case 'mail_pref':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('buyer'); $on = !empty(body()['on']);
    db()->prepare('UPDATE users SET consent_mail=? WHERE id=?')->execute([$on ? now() : null, $u['id']]); out(['ok' => true]);

  // ---------- производитель ----------
  case 'brand':
    $u = need('brand');
    if (!(int)$u['approved']) out(['ok' => true, 'user' => $u, 'pending' => true]);
    $q = db()->prepare('SELECT id,title,slug FROM products WHERE brand_id=? ORDER BY id'); $q->execute([$u['id']]); $products = $q->fetchAll();
    foreach ($products as &$p) {
      $p['opens'] = 0; $p['finished'] = 0; $p['steps'] = [];
      if ($p['slug'] === '') continue;
      $e = db()->prepare("SELECT sid, MAX(step) mx, MAX(total) total FROM events WHERE slug=? AND ts >= ? GROUP BY sid");
      $e->execute([$p['slug'], date('c', time() - 86400 * 90)]); $rows = $e->fetchAll();
      $p['opens'] = count($rows); $total = 0; foreach ($rows as $r) $total = max($total, (int)$r['total']);
      $p['finished'] = count(array_filter($rows, fn($r) => (int)$r['mx'] >= (int)$r['total']));
      $reach = array_fill(1, max(1, $total), 0);
      foreach ($rows as $r) for ($i = 1; $i <= min((int)$r['mx'], $total); $i++) $reach[$i]++;
      $t = db()->prepare("SELECT step, ms FROM events WHERE slug=? AND ms > 0 AND ms < 1800000 AND ts >= ?");
      $t->execute([$p['slug'], date('c', time() - 86400 * 90)]); $times = [];
      foreach ($t->fetchAll() as $r) $times[(int)$r['step']][] = (int)$r['ms'];
      for ($i = 1; $i <= $total; $i++) {
        $m = $times[$i] ?? []; sort($m); $med = $m ? $m[intdiv(count($m), 2)] : 0;
        $p['steps'][] = ['step' => $i, 'reached' => $reach[$i] ?? 0, 'median_s' => (int)round($med / 1000)];
      }
    }
    unset($p);
    $ids = array_column($products, 'id') ?: [0]; $in = implode(',', array_map('intval', $ids));
    $buyers = db()->query("SELECT u.email, COALESCE(p.title,'') product, i.serial, i.created, u.consent_mail FROM items i JOIN users u ON u.id=i.user_id JOIN products p ON p.id=i.product_id WHERE i.product_id IN ($in) ORDER BY i.id DESC LIMIT 500")->fetchAll();
    foreach ($buyers as &$x) { $x['mail_ok'] = (bool)$x['consent_mail']; unset($x['consent_mail']); } unset($x);
    $reqs = db()->query("SELECT r.id,r.part,r.qty,r.status,r.created,p.title product,u.email FROM requests r JOIN items i ON i.id=r.item_id JOIN products p ON p.id=i.product_id JOIN users u ON u.id=i.user_id WHERE i.product_id IN ($in) ORDER BY r.id DESC LIMIT 300")->fetchAll();
    $serials = db()->query("SELECT COUNT(*) FROM serials WHERE product_id IN ($in)")->fetchColumn();
    out(['ok' => true, 'user' => $u, 'products' => $products, 'buyers' => $buyers, 'requests' => $reqs, 'serials' => (int)$serials]);

  case 'req_status':
    if ($method !== 'POST') err('Только POST', 405);
    $u = need('brand'); if (!(int)$u['approved']) err('Кабинет ещё не открыт', 403); $b = body();
    $st = in_array($b['status'] ?? '', ['new', 'sent', 'done'], true) ? $b['status'] : 'sent';
    $q = db()->prepare('UPDATE requests SET status=? WHERE id=? AND item_id IN (SELECT i.id FROM items i JOIN products p ON p.id=i.product_id WHERE p.brand_id=?)');
    $q->execute([$st, (int)($b['id'] ?? 0), $u['id']]); out(['ok' => true]);

  case 'export':
    $u = need('brand'); if (!(int)$u['approved']) err('Кабинет ещё не открыт', 403);
    header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="izi-pokupateli.csv"');
    $q = db()->prepare('SELECT u.email, p.title, i.serial, i.created, CASE WHEN u.consent_mail IS NULL THEN "нет" ELSE "да" END FROM items i JOIN users u ON u.id=i.user_id JOIN products p ON p.id=i.product_id WHERE p.brand_id=?');
    $q->execute([$u['id']]); $f = fopen('php://output', 'w'); fwrite($f, "\xEF\xBB\xBF");
    fputcsv($f, ['email', 'товар', 'серийный номер', 'дата', 'согласие на рассылки'], ';');
    foreach ($q->fetchAll(PDO::FETCH_NUM) as $row) fputcsv($f, $row, ';'); exit;

  // ---------- админ ----------
  case 'admin':
    need('admin');
    $brands = db()->query("SELECT id,email,name,company,phone,where_sell,note,approved,created FROM users WHERE role='brand' ORDER BY approved, id DESC")->fetchAll();
    $products = db()->query("SELECT p.id,p.title,p.slug,p.brand_id,u.company,(SELECT COUNT(*) FROM serials s WHERE s.product_id=p.id) serials FROM products p LEFT JOIN users u ON u.id=p.brand_id ORDER BY p.id DESC")->fetchAll();
    $counts = db()->query("SELECT (SELECT COUNT(*) FROM users WHERE role='buyer') buyers, (SELECT COUNT(*) FROM requests) requests, (SELECT COUNT(DISTINCT sid) FROM events) opens")->fetch();
    out(['ok' => true, 'brands' => $brands, 'products' => $products, 'counts' => $counts]);

  case 'approve':
    if ($method !== 'POST') err('Только POST', 405);
    need('admin'); $b = body();
    db()->prepare("UPDATE users SET approved=? WHERE id=? AND role='brand'")->execute([!empty($b['on']) ? 1 : 0, (int)($b['id'] ?? 0)]); out(['ok' => true]);

  case 'product':
    if ($method !== 'POST') err('Только POST', 405);
    need('admin'); $b = body();
    $title = s($b['title'] ?? '', 150); if ($title === '') err('Название товара');
    $slug = preg_replace('/[^a-z0-9-]/', '', strtolower(s($b['slug'] ?? '', 60)));
    db()->prepare('INSERT INTO products(brand_id,slug,title,created) VALUES(?,?,?,?)')->execute([(int)($b['brand'] ?? 0) ?: null, $slug, $title, now()]);
    out(['ok' => true]);

  case 'serials':
    if ($method !== 'POST') err('Только POST', 405);
    need('admin'); $b = body(); $pid = (int)($b['product'] ?? 0);
    $list = array_unique(array_filter(array_map('serial_norm', preg_split('/[\s,;]+/', (string)($b['list'] ?? '')))));
    if (!$pid || !$list) err('Товар и номера');
    $q = db()->prepare('INSERT OR IGNORE INTO serials(serial,product_id,created) VALUES(?,?,?)'); $n = 0;
    foreach (array_slice($list, 0, 20000) as $x) { $q->execute([$x, $pid, now()]); $n += $q->rowCount(); }
    db()->prepare('UPDATE items SET product_id=? WHERE product_id IS NULL AND serial IN (SELECT serial FROM serials WHERE product_id=?)')->execute([$pid, $pid]);
    out(['ok' => true, 'added' => $n]);

  case 'del_user':
    if ($method !== 'POST') err('Только POST', 405);
    need('admin'); $id = (int)(body()['id'] ?? 0);
    $pdo = db(); $pdo->beginTransaction();
    $pdo->prepare('DELETE FROM requests WHERE item_id IN (SELECT id FROM items WHERE user_id=?)')->execute([$id]);
    $pdo->prepare('DELETE FROM items WHERE user_id=?')->execute([$id]);
    $pdo->prepare('UPDATE products SET brand_id=NULL WHERE brand_id=?')->execute([$id]);
    $pdo->prepare("DELETE FROM users WHERE id=? AND role<>'admin'")->execute([$id]);
    $pdo->commit(); out(['ok' => true]);

  default:
    err('Неизвестное действие', 404);
  }
} catch (Throwable $e) {
  error_log('izi api: ' . $e->getMessage());
  err('Ошибка на сервере. Попробуйте ещё раз.', 500);
}
