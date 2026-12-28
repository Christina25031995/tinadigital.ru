<?php
// Копия базы раз в сутки: izi-data/backup/izi-ГГГГ-ММ-ДД.sqlite, храним 14 последних.
// Внутри вся база и строки заявок с сайта (таблица leads_log). Чертежи и документы сюда не входят.
// Восстановить: положить копию вместо izi-data/izi.sqlite и удалить рядом izi.sqlite-wal и izi.sqlite-shm.
const BACKUP_KEEP = 14;

function backup_dir(): string { return data_dir() . '/backup'; }
function backup_list(): array { $l = glob(backup_dir() . '/izi-????-??-??.sqlite') ?: []; rsort($l); return $l; }

// VACUUM INTO есть только в SQLite 3.27+. На старой версии берём встроенное копирование PHP, иначе копируем файлы, пока запись закрыта.
function backup_copy(string $tmp): void {
  $how = $GLOBALS['backup_how'] ?? '';
  if ($how === '') $how = version_compare((string)db()->query('SELECT sqlite_version()')->fetchColumn(), '3.27', '>=') ? 'vacuum' : (class_exists('SQLite3') && method_exists('SQLite3', 'backup') ? 'ext' : 'files');
  if ($how === 'vacuum') { db()->exec('VACUUM INTO ' . db()->quote($tmp)); return; }
  $src = data_dir() . '/izi.sqlite';
  if ($how === 'ext') {
    $a = new SQLite3($src, SQLITE3_OPEN_READWRITE); $a->busyTimeout(5000); $b = new SQLite3($tmp);
    $ok = $a->backup($b); $b->close(); $a->close(); if (!$ok) throw new RuntimeException('копирование SQLite3 не прошло'); return;
  }
  db()->exec('BEGIN IMMEDIATE');
  try { $ok = copy($src, $tmp) && (!is_file("$src-wal") || copy("$src-wal", "$tmp-wal")); } finally { db()->exec('COMMIT'); }
  if (!$ok) throw new RuntimeException('файл базы не скопировался');
}

function backup_make(string $to): void {
  $tmp = $to . '.' . bin2hex(random_bytes(4)) . '.tmp';
  try {
    backup_copy($tmp); chmod($tmp, 0600);
    $c = new PDO('sqlite:' . $tmp, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $c->exec('CREATE TABLE IF NOT EXISTS leads_log(line TEXT)'); $c->exec('DELETE FROM leads_log');
    $f = dirname(__DIR__) . '/.leads.log'; $c->beginTransaction(); $q = $c->prepare('INSERT INTO leads_log(line) VALUES(?)');
    foreach (is_file($f) ? (file($f, FILE_IGNORE_NEW_LINES) ?: []) : [] as $l) $q->execute([$l]);
    $c->commit(); $q = null;
    $c->query('PRAGMA journal_mode=DELETE')->fetchAll(); $ok = $c->query('PRAGMA integrity_check')->fetchColumn(); $n = (int)$c->query('SELECT COUNT(*) FROM users')->fetchColumn(); $c = null;
    if ($ok !== 'ok') throw new RuntimeException('копия повреждена'); if ($n < 1 && (int)db()->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0) throw new RuntimeException('копия пустая');
    if (!rename($tmp, $to)) throw new RuntimeException('файл не сохранился');
  } finally { foreach ([$tmp, "$tmp-journal", "$tmp-wal", "$tmp-shm"] as $x) if (is_file($x)) @unlink($x); }
}

/** Вызывает расписание каждые 15 минут, работа делается один раз в сутки. */
function backup_daily(): string {
  $d = backup_dir(); if (!is_dir($d)) @mkdir($d, 0700);
  $to = "$d/izi-" . date('Y-m-d') . '.sqlite'; if (is_file($to)) return 'есть';
  $lock = @fopen("$d/.lock", 'c'); if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) return 'идёт';
  clearstatcache(); if (is_file($to)) return 'есть';
  try {
    backup_make($to); foreach (array_slice(backup_list(), BACKUP_KEEP) as $old) @unlink($old); @unlink(data_dir() . '/.backup-err'); return 'сделана';
  } catch (Throwable $e) {
    // пишем один раз в сутки, а не каждые 15 минут
    @file_put_contents(data_dir() . '/.backup-err', $e->getMessage()); $m = data_dir() . '/.backup-fail'; $new = @file_get_contents($m) !== date('Y-m-d');
    // если и отметка не пишется (диск полон), письмо уходит только в 9 утра
    if ($new && (@file_put_contents($m, date('Y-m-d')) === 10 || (date('G') === '9' && (int)date('i') < 15))) { notify('izi: копия базы не сделалась', "Сегодня не получилось сохранить копию базы кабинетов. Попробуем снова через 15 минут.\n\nПричина: " . $e->getMessage()); }
    return 'ошибка';
  }
}
