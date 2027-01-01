<?php
// izi: где лежит база и как она устроена.
declare(strict_types=1);
require_once __DIR__ . '/jobs.php';
require_once __DIR__ . '/docs.php';
require_once __DIR__ . '/cdek.php';

function data_dir(): string {
  if (getenv('IZI_DATA')) return getenv('IZI_DATA');
  $up = dirname($_SERVER['DOCUMENT_ROOT'] ?: dirname(__DIR__));
  $d = $up . '/izi-data';
  if ((is_dir($d) || @mkdir($d, 0700)) && is_writable($d)) return $d;
  // внутри папки сайта базу не храним: лучше кабинет временно не откроется, чем данные окажутся в открытом доступе
  throw new RuntimeException('папка данных недоступна');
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
    CREATE TABLE IF NOT EXISTS ratings(slug TEXT NOT NULL, sid TEXT NOT NULL, step INTEGER NOT NULL, score INTEGER NOT NULL, comment TEXT DEFAULT '', ts TEXT NOT NULL, PRIMARY KEY(slug,sid,step));
    CREATE TABLE IF NOT EXISTS clicks(id INTEGER PRIMARY KEY, slug TEXT NOT NULL, sid TEXT NOT NULL, step INTEGER NOT NULL, item TEXT NOT NULL, ts TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS resets(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, ts INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lead_state(k TEXT PRIMARY KEY, done TEXT DEFAULT '', who TEXT DEFAULT '', reminded TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS hits(k TEXT PRIMARY KEY, t INTEGER NOT NULL, n INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS holds(slug TEXT PRIMARY KEY, note TEXT DEFAULT '', who TEXT DEFAULT '', ts TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY, ts TEXT NOT NULL, who TEXT NOT NULL, act TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts(ip TEXT NOT NULL, ts INTEGER NOT NULL);");
  // новые поля к уже существующей базе
  jobs_schema($p); docs_schema($p); cdek_schema($p);
  $add = ['users' => ['city TEXT', 'inn TEXT', 'offer_at TEXT', 'offer_ver TEXT', 'offer_ip TEXT', 'mute INTEGER', 'consent_ver TEXT'], 'items' => ['bought TEXT', 'slug TEXT', 'scan INTEGER'], 'requests' => ['way TEXT', 'city TEXT', 'addr TEXT', 'fio TEXT', 'phone TEXT', 'note TEXT', 'track TEXT', 'point TEXT', 'cdek_uuid TEXT', 'kind TEXT'],
          'products' => ['warranty_m INTEGER', 'care TEXT', 'docs TEXT', 'shop TEXT', 'paper TEXT'],
          'jobs' => ['ver TEXT'], 'job_msgs' => ['uid INTEGER'], 'job_steps' => ['uid INTEGER', 'ver TEXT']];
  foreach ($add as $tb => $cols) {
    $have = array_column($p->query("PRAGMA table_info($tb)")->fetchAll(), 'name');
    foreach ($cols as $c) if (!in_array(explode(' ', $c)[0], $have, true)) $p->exec("ALTER TABLE $tb ADD COLUMN $c DEFAULT " . (substr($c, -7) === 'INTEGER' ? '0' : "''"));
  }
  return $p;
}
// Инструкция снята с публикации: в ней нашли ошибку. Главная запись в базе, а файл-метка /.hold/<адрес> нужен серверу,
// чтобы закрыть и саму страницу, и шаги с картинками, и PDF (правило в .htaccess).
function hold_get(string $slug): ?array { if ($slug === '') return null; $q = db()->prepare('SELECT * FROM holds WHERE slug=?'); $q->execute([$slug]); return $q->fetch() ?: null; }
function hold_sync(): bool {
  $d = dirname(__DIR__) . '/.hold'; $want = db()->query('SELECT slug FROM holds')->fetchAll(PDO::FETCH_COLUMN); if ($want && !is_dir($d)) @mkdir($d, 0755); $ok = true;
  foreach ($want as $s) if (!is_file("$d/$s") && @file_put_contents("$d/$s", '1') === false) $ok = false;
  foreach (glob("$d/*") ?: [] as $f) if (!in_array(basename($f), $want, true) && !@unlink($f)) $ok = false;
  clearstatcache(); return $ok;
}
// Кто и что сделал с доступом и данными: видит владелец в разделе «Команда».
function journal(array $u, string $act): void { db()->prepare('INSERT INTO journal(ts,who,act) VALUES(?,?,?)')->execute([date('c'), ($u['name'] ?? '') ?: (($u['company'] ?? '') ?: $u['email']), $act]); }
function izi_session(): void {
  $local = PHP_SAPI === 'cli-server';
  session_name('izi_s');
  session_set_cookie_params(['lifetime' => 60 * 60 * 24 * 30, 'path' => '/', 'secure' => !$local, 'httponly' => true, 'samesite' => 'Lax']);
  ini_set('session.save_path', data_dir()); ini_set('session.gc_maxlifetime', (string)(60 * 60 * 24 * 30));
  session_start();
}
// Название инструкции, которой нет среди товаров (наши демо): берём из самой страницы. Пусто, если такой инструкции нет.
function instr_title(string $slug): string {
  $f = dirname(__DIR__) . "/$slug/index.html"; if (!preg_match('/^[a-z0-9-]+$/', $slug) || !is_file($f)) return '';
  $t = (string)file_get_contents($f); if (strpos($t, 'createViewer(') === false || !preg_match('~<title>(.*?)</title>~s', $t, $m)) return '';
  $t = trim(preg_replace(['~\s*\|.*$~us', '~^3D.инструкция( по сборке)?:\s*~u'], '', html_entity_decode($m[1]))); return mb_strtoupper(mb_substr($t, 0, 1)) . mb_substr($t, 1);
}
// Товар в кабинет покупателя, без повторов. $scan: открыл по QR, но сам ещё не зарегистрировал; такие товары производитель не видит.
function item_add(int $uid, ?int $pid, string $text, string $serial, string $slug = '', bool $scan = false): bool {
  if ($pid) $slug = '';
  $q = db()->prepare('SELECT id,product_id,product_text,serial,slug FROM items WHERE user_id=? ORDER BY id'); $q->execute([$uid]); $all = $q->fetchAll(); $hit = null;
  $same = fn($i) => $pid ? (int)$i['product_id'] === $pid : (!$i['product_id'] && ($slug !== '' ? $i['slug'] === $slug : $i['product_text'] === $text));
  if ($serial !== '') { foreach ($all as $i) if ($i['serial'] === $serial && ($same($i) || !$i['product_id'])) $hit = $i; if (!$hit) foreach ($all as $i) if ($i['serial'] === '' && ($pid || $slug !== '' || $text !== '') && $same($i)) $hit = $i; }
  else foreach ($all as $i) if ($same($i)) $hit = $i;
  if ($hit) {
    db()->prepare('UPDATE items SET product_id=COALESCE(product_id,?), serial=CASE WHEN serial=\'\' THEN ? ELSE serial END, scan=CASE WHEN ? THEN scan ELSE 0 END WHERE id=?')->execute([$pid, $serial, $scan ? 1 : 0, $hit['id']]);
    return false;
  }
  if (count($all) >= 200) return false;
  db()->prepare('INSERT INTO items(user_id,product_id,product_text,serial,slug,scan,created) VALUES(?,?,?,?,?,?,?)')->execute([$uid, $pid, $text, $serial, $slug, $scan ? 1 : 0, date('c')]); return true;
}
// Скан QR без входа: запоминаем в этом браузере на 30 дней, кабинет заберёт после входа.
function scan_cookie(string $v): void { setcookie('izi_scan', $v, ['expires' => $v === '' ? 1 : time() + 86400 * 30, 'path' => '/', 'secure' => PHP_SAPI !== 'cli-server', 'httponly' => true, 'samesite' => 'Lax']); }
function scan_keep(?int $pid, string $slug, string $serial): void {
  $k = ($pid ?: $slug) . '.' . $serial; $l = array_filter(explode('~', (string)($_COOKIE['izi_scan'] ?? '')), fn($x) => $x !== '' && $x !== $k); $l[] = $k; scan_cookie(implode('~', array_slice($l, -10)));
}
function scan_take(int $uid): void {
  $c = (string)($_COOKIE['izi_scan'] ?? ''); if ($c === '') return;
  foreach (array_slice(explode('~', $c), 0, 10) as $x) {
    if (!preg_match('/^([a-z0-9-]{1,60})\.([A-Z0-9-]{0,40})$/', $x, $m)) continue;
    if (ctype_digit($m[1])) { $q = db()->prepare('SELECT id FROM products WHERE id=?'); $q->execute([(int)$m[1]]); if ($id = (int)$q->fetchColumn()) item_add($uid, $id, '', $m[2], '', true); }
    elseif (($t = instr_title($m[1])) !== '') item_add($uid, null, $t, $m[2], $m[1], true);
  }
  scan_cookie('');
}
// Кому из команды приходят письма о заявках, файлах и правках. Если никому, письма получает владелец.
function staff_emails(string $owner): array {
  try { $e = db()->query("SELECT email FROM users WHERE role='admin' AND mute=0 AND pass<>''")->fetchAll(PDO::FETCH_COLUMN); } catch (Throwable $x) { error_log('izi staff: ' . $x->getMessage()); $e = []; }
  return $e ?: [$owner];
}
// Заявки с формы: строки пишет send.php в .leads.log, отметки «ответили» и «напомнили» лежат в базе.
function leads_all(int $n = 100): array {
  $f = dirname(__DIR__) . '/.leads.log'; if (!is_file($f)) return [];
  $st = []; foreach (db()->query('SELECT * FROM lead_state') as $r) $st[$r['k']] = $r;
  $out = [];
  foreach (array_slice(array_reverse(file($f, FILE_IGNORE_NEW_LINES)), 0, $n) as $l) {
    $c = explode("\t", $l) + array_fill(0, 7, ''); $k = md5($l);
    $out[] = ['k' => $k, 'ts' => $c[0], 'kind' => $c[1], 'company' => $c[2], 'product' => $c[3], 'contact' => $c[4], 'name' => $c[5], 'who' => $c[6],
              'done' => $st[$k]['done'] ?? '', 'by' => $st[$k]['who'] ?? '', 'reminded' => $st[$k]['reminded'] ?? ''];
  }
  return $out;
}
