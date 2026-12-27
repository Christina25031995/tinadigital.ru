<?php
// izi: где лежит база и как она устроена.
declare(strict_types=1);
require_once __DIR__ . '/jobs.php';
require_once __DIR__ . '/docs.php';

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
    CREATE TABLE IF NOT EXISTS ratings(slug TEXT NOT NULL, sid TEXT NOT NULL, step INTEGER NOT NULL, score INTEGER NOT NULL, comment TEXT DEFAULT '', ts TEXT NOT NULL, PRIMARY KEY(slug,sid,step));
    CREATE TABLE IF NOT EXISTS clicks(id INTEGER PRIMARY KEY, slug TEXT NOT NULL, sid TEXT NOT NULL, step INTEGER NOT NULL, item TEXT NOT NULL, ts TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS resets(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, ts INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lead_state(k TEXT PRIMARY KEY, done TEXT DEFAULT '', who TEXT DEFAULT '', reminded TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS attempts(ip TEXT NOT NULL, ts INTEGER NOT NULL);");
  // новые поля к уже существующей базе
  $add = ['users' => ['city TEXT', 'inn TEXT', 'offer_at TEXT', 'offer_ver TEXT', 'offer_ip TEXT', 'mute INTEGER'], 'items' => ['bought TEXT'],
          'products' => ['warranty_m INTEGER', 'care TEXT', 'docs TEXT', 'shop TEXT', 'paper TEXT']];
  foreach ($add as $tb => $cols) {
    $have = array_column($p->query("PRAGMA table_info($tb)")->fetchAll(), 'name');
    foreach ($cols as $c) if (!in_array(explode(' ', $c)[0], $have, true)) $p->exec("ALTER TABLE $tb ADD COLUMN $c DEFAULT " . (substr($c, -7) === 'INTEGER' ? '0' : "''"));
  }
  jobs_schema($p); docs_schema($p);
  return $p;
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
