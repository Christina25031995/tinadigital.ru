<?php
// izi: документы товара (паспорт, гарантия, инструкция). Производитель загружает, покупатель открывает по QR без входа.
// Файлы лежат рядом с базой, вне папки сайта. Замена не стирает прежний файл: он остаётся в истории с датами.
declare(strict_types=1);

const DOC_KINDS = ['pass' => 'Паспорт изделия', 'war' => 'Гарантия', 'man' => 'Инструкция', 'cert' => 'Сертификат или декларация', 'other' => 'Документ'];
const DOC_TYPES = ['pdf' => 'application/pdf', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];
const DOC_MAX = 50 * 1048576;
const DOC_COUNT = 30;

function docs_schema(PDO $p): void {
  $p->exec("CREATE TABLE IF NOT EXISTS docs(id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), root INTEGER DEFAULT 0, ver INTEGER DEFAULT 1, kind TEXT NOT NULL,
      title TEXT DEFAULT '', name TEXT NOT NULL, size INTEGER NOT NULL, user_id INTEGER NOT NULL, created TEXT NOT NULL, done INTEGER DEFAULT 0, old_at TEXT DEFAULT '');
    CREATE INDEX IF NOT EXISTS docs_p ON docs(product_id, done);");
}
function doc_path(int $pid, int $id): string { return data_dir() . "/docs/$pid/$id.bin"; }
// Что сейчас действует. Только эти файлы видны по QR.
function docs_live(int $pid): array {
  $q = db()->prepare("SELECT id,kind,title,name,size,ver,created FROM docs WHERE product_id=? AND done=1 AND old_at='' ORDER BY CASE kind WHEN 'pass' THEN 1 WHEN 'war' THEN 2 WHEN 'man' THEN 3 WHEN 'cert' THEN 4 ELSE 5 END, id"); $q->execute([$pid]);
  return array_map(fn($d) => ['title' => $d['title'] !== '' ? $d['title'] : DOC_KINDS[$d['kind']]] + $d, $q->fetchAll());
}
function doc_ext(string $n): string { return strtolower(pathinfo($n, PATHINFO_EXTENSION)); }
// Содержимое должно совпадать с расширением: по QR отдаём только настоящие PDF и картинки.
function doc_real(string $path, string $ext): bool {
  $h = (string)file_get_contents($path, false, null, 0, 1024);
  if ($ext === 'pdf') return strpos($h, '%PDF-') !== false;
  if ($ext === 'png') return strncmp($h, "\x89PNG\r\n\x1a\n", 8) === 0;
  if ($ext === 'webp') return strncmp($h, 'RIFF', 4) === 0 && substr($h, 8, 4) === 'WEBP';
  return strncmp($h, "\xFF\xD8\xFF", 3) === 0;
}
function doc_send(array $d): void {
  $p = doc_path((int)$d['product_id'], (int)$d['id']); if (!is_file($p)) { http_response_code(404); exit; }
  header('Content-Type: ' . (DOC_TYPES[doc_ext($d['name'])] ?? 'application/octet-stream')); header('Content-Length: ' . filesize($p)); header('X-Content-Type-Options: nosniff'); header('X-Robots-Tag: noindex');
  header("Content-Disposition: inline; filename*=UTF-8''" . rawurlencode($d['name'])); header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'"); header('Cache-Control: private, max-age=600');
  while (ob_get_level()) ob_end_clean(); readfile($p); exit;
}

function docs_api(string $a, string $method): void {
  $u = need('any'); $adm = $u['role'] === 'admin'; if ($u['role'] === 'buyer') err('Нет доступа', 403);
  if (!$adm && !(int)$u['approved']) err('Документы можно добавить, когда мы откроем кабинет', 403);
  if (!in_array($a, ['docs', 'doc_file'], true) && $method !== 'POST') err('Только POST', 405);
  $prod = function ($id) use ($u, $adm): int { $q = db()->prepare('SELECT id FROM products WHERE id=? AND (brand_id=? OR ?)'); $q->execute([(int)$id, $u['id'], $adm ? 1 : 0]); $x = (int)$q->fetchColumn(); if (!$x) err('Товар не найден', 404); return $x; };
  $doc = function ($id) use ($prod): array { $q = db()->prepare('SELECT * FROM docs WHERE id=?'); $q->execute([(int)$id]); $d = $q->fetch(); if (!$d) err('Документ не найден', 404); $prod($d['product_id']); return $d; };

  switch ($a) {
  case 'docs':
    $q = db()->prepare('SELECT p.id,p.title,p.slug,p.warranty_m,p.care,p.paper,b.company FROM products p LEFT JOIN users b ON b.id=p.brand_id WHERE p.brand_id=? OR ? ORDER BY p.id'); $q->execute([$u['id'], $adm ? 1 : 0]); $ps = $q->fetchAll();
    $q = db()->prepare('SELECT id,root,ver,kind,title,name,size,created,old_at FROM docs WHERE product_id=? AND done=1 ORDER BY id DESC');
    foreach ($ps as &$p) { $q->execute([$p['id']]); $p['files'] = $q->fetchAll(); } unset($p);
    out(['ok' => true, 'products' => $ps]);

  case 'doc_product':
    // Товар без 3D-инструкции: только документы и гарантия.
    if ($adm) err('Нет доступа', 403); $t = s(body()['title'] ?? '', 150); if ($t === '') err('Напишите название товара');
    $q = db()->prepare('SELECT COUNT(*) FROM products WHERE brand_id=?'); $q->execute([$u['id']]); if ((int)$q->fetchColumn() >= 300) err('Слишком много товаров. Напишите нам, увеличим.');
    db()->prepare('INSERT INTO products(brand_id,title,created) VALUES(?,?,?)')->execute([$u['id'], $t, now()]); out(['ok' => true, 'id' => (int)db()->lastInsertId()]);

  case 'doc_info':
    $b = body(); $pid = $prod($b['product'] ?? 0);
    db()->prepare('UPDATE products SET warranty_m=?, care=?, paper=? WHERE id=?')->execute([max(0, min(240, (int)($b['warranty_m'] ?? 0))), txt($b['care'] ?? '', 2000), s($b['paper'] ?? '', 150), $pid]); out(['ok' => true]);

  case 'doc_upload':
    // Частями, как файлы инструкций. Старая версия уходит в историю, только когда новая дошла целиком.
    $off = (int)($_GET['off'] ?? 0); $fid = (int)($_GET['file'] ?? 0);
    if ($off === 0) {
      $pid = $prod($_GET['product'] ?? 0); $name = str_replace(['/', '\\', '"'], '_', s($_GET['name'] ?? '', 180)); $size = (int)($_GET['size'] ?? 0);
      if (!isset(DOC_TYPES[doc_ext($name)])) err("Файл «{$name}» не подходит. Нужен PDF, JPG или PNG."); if ($size < 1) err("Файл «{$name}» пустой"); if ($size > DOC_MAX) err("Файл «{$name}» больше 50 МБ");
      $kind = (string)($_GET['kind'] ?? ''); $title = s($_GET['title'] ?? '', 100); $root = 0; $ver = 1;
      if ((int)($_GET['replace'] ?? 0)) { $o = $doc($_GET['replace']); if ((int)$o['product_id'] !== $pid || $o['old_at'] !== '') err('Этот документ уже заменён. Обновите страницу.', 409); $kind = $o['kind']; $title = $o['title']; $root = (int)$o['root'] ?: (int)$o['id']; $ver = (int)$o['ver'] + 1; }
      if (!isset(DOC_KINDS[$kind])) err('Выберите, что это за документ');
      if (!$root && count(docs_live($pid)) >= DOC_COUNT) err('У одного товара помещается до ' . DOC_COUNT . ' документов');
      $q = db()->prepare('SELECT id FROM docs WHERE product_id=? AND done=0 AND created < ?'); $q->execute([$pid, date('c', time() - 86400)]);
      foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $x) { @unlink(doc_path($pid, (int)$x)); db()->prepare('DELETE FROM docs WHERE id=?')->execute([$x]); }
      db()->prepare('INSERT INTO docs(product_id,root,ver,kind,title,name,size,user_id,created) VALUES(?,?,?,?,?,?,?,?,?)')->execute([$pid, $root, $ver, $kind, $title, $name, $size, $u['id'], now()]); $fid = (int)db()->lastInsertId();
      $dir = dirname(doc_path($pid, $fid)); if (!is_dir($dir)) @mkdir($dir, 0700, true);
      $d = $doc($fid);
    } else { $d = $doc($fid); if ((int)$d['done'] || (int)$d['user_id'] !== (int)$u['id']) err('Файл не найден', 404); }
    $pid = (int)$d['product_id']; $size = (int)$d['size']; $p = doc_path($pid, $fid); clearstatcache(); if (($off ? (int)@filesize($p) : 0) !== $off) err('Загрузка прервалась. Попробуйте ещё раз.', 409);
    $in = fopen('php://input', 'rb'); $f = fopen($p, $off ? 'ab' : 'wb'); if (!$f) err('Не получилось сохранить файл', 500);
    $n = stream_copy_to_stream($in, $f, $size - $off); fclose($f); $off += (int)$n; if (!$n) err('Файл не дошёл. Попробуйте ещё раз.');
    if ($off >= $size) {
      if (!doc_real($p, doc_ext($d['name']))) { @unlink($p); db()->prepare('DELETE FROM docs WHERE id=?')->execute([$fid]); err('Файл не открывается как PDF или картинка. Сохраните его заново.'); }
      $pdo = db(); $pdo->beginTransaction();
      if ((int)$d['root']) $pdo->prepare("UPDATE docs SET old_at=? WHERE (id=? OR root=?) AND id<>? AND done=1 AND old_at=''")->execute([now(), $d['root'], $d['root'], $fid]);
      $pdo->prepare('UPDATE docs SET done=1, created=? WHERE id=?')->execute([now(), $fid]); $pdo->commit();
    }
    out(['ok' => true, 'file' => $fid, 'off' => $off, 'done' => $off >= $size]);

  case 'doc_hide':
    // Убираем со страницы товара, но не из истории.
    $d = $doc(body()['id'] ?? 0); db()->prepare("UPDATE docs SET old_at=? WHERE id=? AND old_at=''")->execute([now(), $d['id']]); out(['ok' => true]);

  case 'doc_file':
    $d = $doc($_GET['id'] ?? 0); session_write_close(); doc_send($d);
  }
  err('Неизвестное действие', 404);
}
