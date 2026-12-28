<?php
// izi: путь инструкции через площадку. Производитель загружает файлы → мы делаем 3D → проверка по шагам → правки → согласование → QR.
// Подключается из index.php. Файлы лежат рядом с базой, вне папки сайта, отдаются только владельцу и админу.
declare(strict_types=1);

const JOB_EXT = ['pdf','jpg','jpeg','png','webp','heic','tif','tiff','dwg','dxf','dwf','step','stp','iges','igs','stl','obj','3mf','3ds','skp','sldprt','sldasm','slddrw','ipt','iam','idw','prt','asm','par','psm','m3d','a3d','cdw','frw','f3d','x_t','sat','zip','rar','7z','doc','docx','xls','xlsx'];
const JOB_FILE_MAX = 200 * 1048576;   // один файл
const JOB_MAX = 500 * 1048576;        // одна инструкция
const JOB_USER_MAX = 3 * 1073741824;  // все инструкции одного производителя
const JOB_KINDS = ['part' => 'Деталь', 'hw' => 'Крепёж', 'order' => 'Порядок', 'text' => 'Текст', 'view' => 'Вид', 'other' => 'Другое'];

function jobs_schema(PDO $p): void {
  $p->exec("CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
      slug TEXT DEFAULT '', steps INTEGER DEFAULT 0, round INTEGER DEFAULT 0, product_id INTEGER, ok_name TEXT DEFAULT '', ok_at TEXT DEFAULT '', seen_brand TEXT DEFAULT '', seen_admin TEXT DEFAULT '', created TEXT NOT NULL, updated TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS job_files(id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), user_id INTEGER NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, fix_id INTEGER DEFAULT 0, shot INTEGER DEFAULT 0, done INTEGER DEFAULT 0, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS job_msgs(id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), role TEXT NOT NULL, text TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS job_steps(job_id INTEGER NOT NULL REFERENCES jobs(id), step INTEGER NOT NULL, ts TEXT NOT NULL, PRIMARY KEY(job_id, step));
    CREATE TABLE IF NOT EXISTS job_fixes(id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), step INTEGER NOT NULL, round INTEGER NOT NULL, part TEXT DEFAULT '', kind TEXT NOT NULL, text TEXT NOT NULL, view TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', reply TEXT DEFAULT '', created TEXT NOT NULL, done_at TEXT DEFAULT '');");
}
function txt($v, int $n): string { return mb_substr(trim(str_replace("\r", '', (string)($v ?? ''))), 0, $n); }
function job_path(int $job, int $file): string { return data_dir() . "/jobs/$job/$file.bin"; }
function job_get($id, array $u): array {
  $q = db()->prepare('SELECT j.*, b.company, b.email brand_email FROM jobs j JOIN users b ON b.id=j.brand_id WHERE j.id=?'); $q->execute([(int)$id]); $j = $q->fetch();
  if (!$j || ($u['role'] !== 'admin' && (int)$j['brand_id'] !== (int)$u['id']) || ($u['role'] === 'admin' && $j['status'] === 'draft')) err('Инструкция не найдена', 404);
  return $j;
}
function job_state(array $j, array $need): void { if (!in_array($j['status'], $need, true)) err('Статус инструкции изменился. Обновите страницу.', 409); }
// Меняем статус, только если за это время его никто не поменял в другой вкладке.
function job_set(array $j, string $st, string $more = '', array $v = []): void {
  $q = db()->prepare("UPDATE jobs SET status=?, updated=? $more WHERE id=? AND status=?"); $q->execute([$st, now(), ...$v, (int)$j['id'], $j['status']]);
  if (!$q->rowCount()) { if (db()->inTransaction()) db()->rollBack(); err('Статус инструкции изменился. Обновите страницу.', 409); }
}
function job_log(int $id, string $role, string $t): void { db()->prepare('INSERT INTO job_msgs(job_id,role,text,created,uid) VALUES(?,?,?,?,?)')->execute([$id, $role, $t, now(), (int)($_SESSION['uid'] ?? 0)]); }
// Отпечаток инструкции. Метки кеша (?v=) и PDF меняются при каждой выкладке сайта, содержание от них не зависит.
function instr_ver(string $slug): string { $f = dirname(__DIR__) . "/$slug/index.html"; return instr_title($slug) === '' ? '' : substr(hash('sha256', preg_replace(['~\?v=\w+~', '~ data-pdf="[^"]*"~'], '', (string)file_get_contents($f))), 0, 16); }
function job_mail(array $j, string $subj, string $text): void { mail_to($j['brand_email'], "izi: $subj", "$text\n\nОткрыть в кабинете: https://izi-3d.ru/lk/#job-{$j['id']}\n\nЭто письмо отправлено автоматически. Ответить можно в кабинете."); }
function job_unlink(int $id): void {
  foreach (glob(data_dir() . "/jobs/$id/*") ?: [] as $f) if (!@unlink($f)) error_log("izi: не удалился файл $f"); @rmdir(data_dir() . "/jobs/$id");
}
// Сначала записи, потом файлы: если база не ответит, материалы останутся на месте.
function job_wipe(int $id): void {
  $pdo = db(); $own = !$pdo->inTransaction(); if ($own) $pdo->beginTransaction();
  foreach (['job_files', 'job_msgs', 'job_steps', 'job_fixes'] as $t) db()->prepare("DELETE FROM $t WHERE job_id=?")->execute([$id]);
  db()->prepare('DELETE FROM jobs WHERE id=?')->execute([$id]);
  if ($own) { $pdo->commit(); job_unlink($id); }
}

function jobs_api(string $a, string $method): void {
  $u = need('any'); if ($u['role'] === 'buyer') err('Нет доступа', 403);
  $adm = $u['role'] === 'admin'; $me = $adm ? 'admin' : 'brand';
  if (!in_array($a, ['jobs', 'job', 'job_file'], true) && $method !== 'POST') err('Только POST', 405);
  $only = function (bool $ok) { if (!$ok) err('Нет доступа', 403); };

  switch ($a) {
  case 'jobs':
    $q = db()->prepare("SELECT j.id,j.title,j.status,j.slug,j.steps,j.round,j.product_id,j.ok_at,j.created,j.updated,j.brand_id,b.company," . ($adm ? 'b.email brand_email,' : '') . "
        (SELECT COUNT(*) FROM job_files f WHERE f.job_id=j.id AND f.done=1 AND f.shot=0) files,
        (SELECT COUNT(*) FROM job_steps s WHERE s.job_id=j.id) oks,
        (SELECT COUNT(*) FROM job_fixes x WHERE x.job_id=j.id AND x.status IN ('open','draft')) fixes,
        (SELECT COUNT(*) FROM job_msgs m WHERE m.job_id=j.id AND m.role=? AND m.created > j.seen_$me) unread
      FROM jobs j JOIN users b ON b.id=j.brand_id WHERE j.status<>'draft'" . ($adm ? '' : ' AND j.brand_id=' . (int)$u['id']) . ' ORDER BY j.updated DESC LIMIT 300');
    $q->execute([$adm ? 'brand' : 'admin']); out(['ok' => true, 'jobs' => $q->fetchAll()]);

  case 'job':
    $j = job_get($_GET['id'] ?? 0, $u); $id = (int)$j['id'];
    $all = function (string $sql) use ($id) { $q = db()->prepare($sql); $q->execute([$id]); return $q->fetchAll(); };
    if (empty($_GET['quiet'])) db()->prepare("UPDATE jobs SET seen_$me=? WHERE id=?")->execute([now(), $id]);
    unset($j['seen_brand'], $j['seen_admin'], $j['brand_id']);
    // черновики правок производителя видит только он сам
    out(['ok' => true, 'role' => $me, 'job' => $j, 'files' => $all('SELECT id,name,size,fix_id,shot,created FROM job_files WHERE job_id=? AND done=1' . ($adm ? " AND fix_id NOT IN (SELECT id FROM job_fixes WHERE status='draft')" : '') . ' ORDER BY id'),
      'msgs' => $all('SELECT role,text,created FROM job_msgs WHERE job_id=? ORDER BY id'), 'oks' => array_map('intval', array_column($all('SELECT step FROM job_steps WHERE job_id=?'), 'step')),
      'fixes' => $all('SELECT id,step,round,part,kind,text,view,status,reply,created FROM job_fixes WHERE job_id=?' . ($adm ? " AND status<>'draft'" : '') . ' ORDER BY step,id')]);

  // ---------- файлы ----------
  case 'job_new':
    $only(!$adm); $b = body(); $title = s($b['title'] ?? '', 150); if ($title === '') err('Напишите название товара');
    $pid = (int)($b['product'] ?? 0);
    if ($pid) { $q = db()->prepare('SELECT 1 FROM products WHERE id=? AND brand_id=?'); $q->execute([$pid, $u['id']]); if (!$q->fetch()) err('Товар не найден', 404); }
    // брошенные черновики старше двух суток убираем
    $q = db()->prepare("SELECT id FROM jobs WHERE brand_id=? AND status='draft' AND created < ?"); $q->execute([$u['id'], date('c', time() - 172800)]);
    foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $old) job_wipe((int)$old);
    $q = db()->prepare("SELECT COUNT(*) FROM jobs WHERE brand_id=? AND status<>'approved'"); $q->execute([$u['id']]);
    if ((int)$q->fetchColumn() >= ((int)$u['approved'] ? 50 : 3)) err((int)$u['approved'] ? 'Слишком много инструкций в работе' : 'Пока кабинет на проверке, можно отправить три инструкции');
    db()->prepare('INSERT INTO jobs(brand_id,title,product_id,created,updated) VALUES(?,?,?,?,?)')->execute([$u['id'], $title, $pid ?: null, now(), now()]); $id = (int)db()->lastInsertId();
    $note = txt($b['note'] ?? '', 3000); if ($note !== '') job_log($id, 'brand', $note);
    out(['ok' => true, 'id' => $id]);

  case 'job_upload':
    // Файл идёт частями: первая часть создаёт запись, следующие дописываются строго с нужного места.
    $j = job_get($_GET['job'] ?? 0, $u); $id = (int)$j['id']; $off = (int)($_GET['off'] ?? 0); $fid = (int)($_GET['file'] ?? 0);
    if ($j['status'] === 'approved') err('Инструкция уже согласована'); if ($off < 0) err('Файл не найден', 404);
    if ($off === 0) {
      $name = str_replace(['/', '\\', '"'], '_', s($_GET['name'] ?? '', 180)); $size = (int)($_GET['size'] ?? 0); $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
      if (!in_array($ext, JOB_EXT, true)) err("Файл «{$name}» не подходит. Нужны PDF, чертежи CAD, фото или архив ZIP.");
      if ($size < 1) err("Файл «{$name}» пустой"); if ($size > JOB_FILE_MAX) err("Файл «{$name}» больше 200 МБ");
      $q = db()->prepare('SELECT COUNT(*) n, COALESCE(SUM(size),0) z FROM job_files WHERE job_id=?'); $q->execute([$id]); $t = $q->fetch();
      if ((int)$t['n'] >= 200 || (int)$t['z'] + $size > JOB_MAX) err('На одну инструкцию помещается до 500 МБ');
      $q = db()->prepare('SELECT COALESCE(SUM(f.size),0) FROM job_files f JOIN jobs x ON x.id=f.job_id WHERE x.brand_id=(SELECT brand_id FROM jobs WHERE id=?)'); $q->execute([$id]);
      if ((int)$q->fetchColumn() + $size > JOB_USER_MAX || (float)(@disk_free_space(data_dir()) ?: 1e12) < $size + 200 * 1048576) err('Место для файлов закончилось. Напишите нам в кабинете, освободим.');
      $fx = (int)($_GET['fix'] ?? 0); if ($fx) { $q = db()->prepare('SELECT 1 FROM job_fixes WHERE id=? AND job_id=?'); $q->execute([$fx, $id]); if (!$q->fetch()) err('Правка не найдена', 404); }
      db()->prepare('INSERT INTO job_files(job_id,user_id,name,size,fix_id,shot,created) VALUES(?,?,?,?,?,?,?)')->execute([$id, $u['id'], $name, $size, $fx, $fx && !empty($_GET['shot']) ? 1 : 0, now()]); $fid = (int)db()->lastInsertId();
      $dir = dirname(job_path($id, $fid)); if (!is_dir($dir)) @mkdir($dir, 0700, true);
    } else {
      $q = db()->prepare('SELECT size FROM job_files WHERE id=? AND job_id=? AND user_id=? AND done=0'); $q->execute([$fid, $id, $u['id']]); $size = (int)$q->fetchColumn(); if (!$size) err('Файл не найден', 404);
    }
    $p = job_path($id, $fid); $in = fopen('php://input', 'rb'); $f = fopen($p, 'ab'); if (!$f) err('Не получилось сохранить файл', 500);
    if (!flock($f, LOCK_EX | LOCK_NB)) err('Загрузка прервалась. Попробуйте ещё раз.', 409);
    clearstatcache(); if ((int)@filesize($p) !== $off) err('Загрузка прервалась. Попробуйте ещё раз.', 409);
    $n = stream_copy_to_stream($in, $f, $size - $off); fclose($f); $off += (int)$n;
    if (!$n) err('Файл не дошёл. Попробуйте ещё раз.');
    if ($off >= $size) {
      $q = db()->prepare('SELECT name FROM job_files WHERE id=?'); $q->execute([$fid]); $nm = (string)$q->fetchColumn();
      if (isset(DOC_TYPES[doc_ext($nm)]) && !doc_real($p, doc_ext($nm))) { @unlink($p); db()->prepare('DELETE FROM job_files WHERE id=?')->execute([$fid]); err("Файл «{$nm}» не открывается как PDF или картинка. Сохраните его заново."); }
      db()->prepare('UPDATE job_files SET done=1 WHERE id=?')->execute([$fid]);
    }
    out(['ok' => true, 'file' => $fid, 'off' => $off, 'done' => $off >= $size]);

  case 'job_file':
    $q = db()->prepare('SELECT id,job_id,name,size FROM job_files WHERE id=? AND done=1'); $q->execute([(int)($_GET['id'] ?? 0)]); $f = $q->fetch(); if (!$f) err('Файл не найден', 404);
    job_get($f['job_id'], $u); $p = job_path((int)$f['job_id'], (int)$f['id']); if (!is_file($p)) err('Файл не найден', 404);
    $type = ['pdf' => 'application/pdf', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'][strtolower(pathinfo($f['name'], PATHINFO_EXTENSION))] ?? null;
    session_write_close(); header('Content-Type: ' . ($type ?? 'application/octet-stream')); header('Content-Length: ' . filesize($p));
    header('Content-Disposition: ' . ($type ? 'inline' : 'attachment') . "; filename*=UTF-8''" . rawurlencode($f['name'])); header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'"); header('Cache-Control: private, no-store');
    while (ob_get_level()) ob_end_clean(); readfile($p); exit;

  case 'job_file_del':
    $only(!$adm); $q = db()->prepare('SELECT job_id,name FROM job_files WHERE id=? AND user_id=?'); $fid = (int)(body()['id'] ?? 0); $q->execute([$fid, $u['id']]); $x = $q->fetch(); $jid = $x ? $x['job_id'] : 0; if (!$jid) err('Файл не найден', 404);
    $j = job_get($jid, $u); job_state($j, ['draft', 'new']); db()->prepare('DELETE FROM job_files WHERE id=?')->execute([$fid]); @unlink(job_path((int)$jid, $fid)); if ($j['status'] === 'new') job_log((int)$jid, 'sys', "Производитель удалил файл «{$x['name']}»"); out(['ok' => true]);

  case 'job_send':
    $only(!$adm); $b = body(); $j = job_get($b['id'] ?? 0, $u); $id = (int)$j['id']; job_state($j, ['draft']);
    // куски, которые не догрузились и были отправлены заново
    $q = db()->prepare('SELECT id FROM job_files WHERE job_id=? AND done=0'); $q->execute([$id]); foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $f) @unlink(job_path($id, (int)$f)); db()->prepare('DELETE FROM job_files WHERE job_id=? AND done=0')->execute([$id]);
    $q = db()->prepare('SELECT name FROM job_files WHERE job_id=?'); $q->execute([$id]); $fs = $q->fetchAll(); if (!$fs) err('Добавьте хотя бы один файл'); if (count($fs) < (int)($b['count'] ?? 1)) err('Не все файлы загрузились');
    $t = s($b['title'] ?? '', 150); if ($t !== '') { db()->prepare('UPDATE jobs SET title=? WHERE id=?')->execute([$t, $id]); $j['title'] = $t; }
    if (array_key_exists('note', $b)) { db()->prepare("DELETE FROM job_msgs WHERE job_id=? AND role='brand'")->execute([$id]); $t = txt($b['note'], 3000); if ($t !== '') job_log($id, 'brand', $t); }
    job_set($j, 'new'); notify("izi: новая инструкция в работу, {$j['company']}", "Компания: {$j['company']}\nТовар: {$j['title']}\nФайлы: " . implode(', ', array_column($fs, 'name')) . "\n\nОткрыть: https://izi-3d.ru/lk/#job-$id");
    out(['ok' => true, 'id' => $id]);

  case 'job_msg':
    $b = body(); $j = job_get($b['id'] ?? 0, $u); $t = txt($b['text'] ?? '', 3000); if ($t === '') err('Напишите сообщение');
    job_log((int)$j['id'], $me, $t); db()->prepare('UPDATE jobs SET updated=? WHERE id=?')->execute([now(), $j['id']]);
    if ($adm) job_mail($j, "вопрос по инструкции «{$j['title']}»", $t); else notify("izi: сообщение, {$j['company']}", "{$j['title']}\n\n$t\n\nhttps://izi-3d.ru/lk/#job-{$j['id']}");
    out(['ok' => true]);

  // ---------- проверка по шагам ----------
  case 'job_ok':
    $only(!$adm); $b = body(); $j = job_get($b['id'] ?? 0, $u); job_state($j, ['review']); $st = (int)($b['step'] ?? 0); if ($st < 1 || $st > (int)$j['steps']) err('Нет такого шага');
    if (empty($b['on'])) { db()->prepare('DELETE FROM job_steps WHERE job_id=? AND step=?')->execute([$j['id'], $st]); out(['ok' => true]); }
    $q = db()->prepare("SELECT 1 FROM job_fixes WHERE job_id=? AND step=? AND status='draft'"); $q->execute([$j['id'], $st]); if ($q->fetch()) err('На этом шаге есть правка. Удалите её, если всё верно.');
    db()->prepare('INSERT OR REPLACE INTO job_steps(job_id,step,ts,uid,ver) VALUES(?,?,?,?,?)')->execute([$j['id'], $st, now(), $u['id'], $j['ver']]);
    db()->prepare("UPDATE job_fixes SET status='closed' WHERE job_id=? AND step=? AND status='done'")->execute([$j['id'], $st]); out(['ok' => true]);

  case 'job_fix':
    $only(!$adm); $b = body(); $j = job_get($b['id'] ?? 0, $u); job_state($j, ['review']); $st = (int)($b['step'] ?? 0); if ($st < 1 || $st > (int)$j['steps']) err('Нет такого шага');
    $kind = (string)($b['kind'] ?? ''); if (!isset(JOB_KINDS[$kind])) err('Выберите, что не так'); $t = txt($b['text'] ?? '', 1500); if ($t === '') err('Напишите, как должно быть');
    $view = ''; if (is_array($b['view'] ?? null) && count($b['view']) === 6) $view = json_encode(array_map(fn($x) => round((float)$x, 4), array_values($b['view'])));
    db()->prepare('INSERT INTO job_fixes(job_id,step,round,part,kind,text,view,created) VALUES(?,?,?,?,?,?,?,?)')->execute([$j['id'], $st, $j['round'], s($b['part'] ?? '', 120), $kind, $t, $view, now()]); $fid = (int)db()->lastInsertId();
    db()->prepare('DELETE FROM job_steps WHERE job_id=? AND step=?')->execute([$j['id'], $st]); out(['ok' => true, 'id' => $fid]);

  case 'job_fix_del':
    $only(!$adm); $b = body(); $j = job_get($b['id'] ?? 0, $u); job_state($j, ['review']); $fx = (int)($b['fix'] ?? 0);
    $q = db()->prepare("DELETE FROM job_fixes WHERE id=? AND job_id=? AND status='draft'"); $q->execute([$fx, $j['id']]);
    if ($q->rowCount()) { $q = db()->prepare('SELECT id FROM job_files WHERE fix_id=? AND job_id=?'); $q->execute([$fx, $j['id']]); foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $f) @unlink(job_path((int)$j['id'], (int)$f)); db()->prepare('DELETE FROM job_files WHERE fix_id=? AND job_id=?')->execute([$fx, $j['id']]); }
    out(['ok' => true]);

  case 'job_return':
    $only(!$adm); $j = job_get(body()['id'] ?? 0, $u); job_state($j, ['review']); $id = (int)$j['id'];
    $q = db()->prepare("SELECT step,kind,part,text FROM job_fixes WHERE job_id=? AND status='draft' ORDER BY step"); $q->execute([$id]); $fx = $q->fetchAll(); if (!$fx) err('Правок пока нет');
    $pdo = db(); $pdo->beginTransaction(); job_set($j, 'fix'); $pdo->prepare("UPDATE job_fixes SET status='open' WHERE job_id=? AND status='draft'")->execute([$id]); job_log($id, 'sys', 'Отправлены правки: ' . count($fx)); $pdo->commit();
    notify("izi: правки, {$j['company']}, {$j['title']}", implode("\n", array_map(fn($x) => "Шаг {$x['step']}, " . JOB_KINDS[$x['kind']] . ($x['part'] !== '' ? " ({$x['part']})" : '') . ": {$x['text']}", $fx)) . "\n\nhttps://izi-3d.ru/lk/#job-$id"); out(['ok' => true]);

  case 'job_approve':
    $only(!$adm); $b = body(); $j = job_get($b['id'] ?? 0, $u); job_state($j, ['review']); $id = (int)$j['id']; $nm = s($b['name'] ?? '', 120); if (mb_strlen($nm) < 5) err('Напишите имя, фамилию и должность');
    $q = db()->prepare('SELECT (SELECT COUNT(*) FROM job_steps WHERE job_id=? AND step<=?) o, (SELECT COUNT(*) FROM job_fixes WHERE job_id=? AND status IN (\'draft\',\'open\')) f'); $q->execute([$id, (int)$j['steps'], $id]); $c = $q->fetch();
    if ((int)$c['f']) err('Есть неотправленные правки'); if ((int)$c['o'] < (int)$j['steps']) err('Проверьте все шаги: принято ' . $c['o'] . ' из ' . $j['steps']);
    if (!(int)$u['approved']) err('Кабинет ещё на проверке. Согласовать инструкцию можно, когда мы его откроем.', 403);
    if (hold_get($j['slug'])) err('Эта инструкция снята с публикации. Напишите нам здесь.', 409);
    // публикуем ровно то, что проверяли
    $ver = instr_ver($j['slug']); if ($ver === '' || ($j['ver'] !== '' && $ver !== $j['ver'])) err('Инструкция изменилась после отправки на проверку. Напишите нам здесь, пришлём её ещё раз.', 409);
    $dir = dirname(job_path($id, 0)); if (!is_dir($dir)) @mkdir($dir, 0700, true);
    if (!@copy(dirname(__DIR__) . "/{$j['slug']}/index.html", "$dir/ok-{$j['round']}-$ver.html")) err('Не получилось сохранить согласованную версию. Попробуйте ещё раз.', 500);
    $pdo = db(); $pdo->beginTransaction(); $pid = (int)$j['product_id'];
    // новая версия подменяет адрес у того же товара, поэтому QR на коробке не меняется
    if ($pid) { $q = $pdo->prepare('UPDATE products SET slug=? WHERE id=? AND brand_id=?'); $q->execute([$j['slug'], $pid, $u['id']]); if (!$q->rowCount()) { $pdo->rollBack(); err('Товар больше не привязан к вашему кабинету. Напишите нам здесь.', 409); } }
    else { $pdo->prepare('INSERT INTO products(brand_id,slug,title,created) VALUES(?,?,?,?)')->execute([$u['id'], $j['slug'], $j['title'], now()]); $pid = (int)$pdo->lastInsertId(); }
    job_set($j, 'approved', ', product_id=?, ok_name=?, ok_at=?, ver=?', [$pid, $nm, now(), $ver]); job_log($id, 'sys', "Инструкция согласована: $nm. Версия $ver"); $pdo->commit();
    notify("izi: согласовано, {$j['company']}, {$j['title']}", "Согласовал: $nm\nКругов правок: " . max(0, (int)$j['round'] - 1) . "\n\nhttps://izi-3d.ru/lk/#job-$id"); out(['ok' => true]);

  // ---------- izi ----------
  case 'job_take':
    $only($adm); $j = job_get(body()['id'] ?? 0, $u); job_state($j, ['new']); job_set($j, 'work'); job_log((int)$j['id'], 'sys', 'Взяли в работу'); job_mail($j, "«{$j['title']}» в работе", 'Файлы получили, делаем 3D-инструкцию. Если чего-то не хватит, спросим в кабинете.'); out(['ok' => true]);

  case 'job_fix_done':
    $only($adm); $b = body(); $j = job_get($b['id'] ?? 0, $u); job_state($j, ['fix']); $on = !empty($b['on']);
    db()->prepare("UPDATE job_fixes SET status=?, reply=?, done_at=? WHERE id=? AND job_id=? AND status IN ('open','done') AND round=?")->execute([$on ? 'done' : 'open', txt($b['reply'] ?? '', 1000), $on ? now() : '', (int)($b['fix'] ?? 0), $j['id'], $j['round']]); out(['ok' => true]);

  case 'job_review':
    $only($adm); $b = body(); $j = job_get($b['id'] ?? 0, $u); job_state($j, ['work', 'fix']); $id = (int)$j['id'];
    $slug = slug_norm($b['slug'] ?? ''); $n = (int)($b['steps'] ?? 0); if ($slug === '' || $n < 1 || $n > 400) err('Выберите готовую инструкцию'); $ver = instr_ver($slug); if ($ver === '') err('Такой инструкции на сайте нет. Сначала выложите её.');
    $q = db()->prepare("SELECT COUNT(*) FROM job_fixes WHERE job_id=? AND status='open'"); $q->execute([$id]); if ((int)$q->fetchColumn()) err('Отметьте все правки исправленными');
    // опубликованную версию не трогаем: покупатели видят её, пока новая не согласована
    $q = db()->prepare('SELECT 1 FROM products WHERE slug=? AND brand_id IS NOT NULL'); $q->execute([$slug]); if ($q->fetch()) err('Этот адрес уже опубликован. Новой версии нужен свой адрес.');
    $q = db()->prepare("SELECT 1 FROM jobs WHERE slug=? AND id<>? AND status IN ('review','fix')"); $q->execute([$slug, $id]); if ($q->fetch()) err('Эту инструкцию уже проверяют в другом задании');
    $pdo = db(); $pdo->beginTransaction();
    // шаги добавились или убавились: номера сдвинулись, проверять надо всё заново
    if ((int)$j['steps'] && (int)$j['steps'] !== $n) db()->prepare('DELETE FROM job_steps WHERE job_id=?')->execute([$id]);
    foreach (array_slice((array)($b['recheck'] ?? []), 0, 400) as $x) db()->prepare('DELETE FROM job_steps WHERE job_id=? AND step=?')->execute([$id, (int)$x]);
    job_set($j, 'review', ', slug=?, steps=?, ver=?, round=round+1', [$slug, $n, $ver]); $first = !(int)$j['round']; job_log($id, 'sys', $first ? '3D-инструкция готова к проверке' : 'Правки внесены, проверьте изменённые шаги'); $pdo->commit();
    job_mail($j, $first ? "проверьте инструкцию «{$j['title']}»" : "правки внесены, «{$j['title']}»", $first ? "3D-инструкция готова. Пройдите её по шагам: на каждом отметьте «Всё верно» или напишите правку." : 'Мы исправили то, что вы отметили. Проверьте изменённые шаги, остальные уже приняты.'); out(['ok' => true]);
  }
  err('Неизвестное действие', 404);
}
