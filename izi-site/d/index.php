<?php
// Страница товара по QR: инструкция, паспорт, гарантия. Без входа. /d/?12 → товар №12, /d/?i=gril → по адресу инструкции, /d/?12&f=5 → файл.
// Оформление берём из готовой демо-страницы /dokumenty/, меняем только содержимое между метками.
declare(strict_types=1);
require __DIR__ . '/../api/store.php';
function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function months(int $m): string { $y = intdiv($m, 12); [$n, $w] = $m % 12 === 0 ? [$y, ['год', 'года', 'лет']] : [$m, ['месяц', 'месяца', 'месяцев']]; $k = $n % 100; $e = $n % 10; return $n . "\u{a0}" . ($k > 10 && $k < 20 ? $w[2] : ($e === 1 ? $w[0] : ($e > 1 && $e < 5 ? $w[1] : $w[2]))); }
header('X-Content-Type-Options: nosniff'); header('X-Robots-Tag: noindex'); header('Cache-Control: no-store');
$id = (int)strtok($_SERVER['QUERY_STRING'] ?? '', '&'); $slug = preg_replace('/[^a-z0-9-]/', '', (string)($_GET['i'] ?? '')); $p = null; $docs = [];
try {
  $sel = 'SELECT p.id,p.title,p.slug,p.warranty_m,p.care,p.paper,p.docs,b.company FROM products p LEFT JOIN users b ON b.id=p.brand_id WHERE ';
  if ($id) { $q = db()->prepare($sel . 'p.id=?'); $q->execute([$id]); $p = $q->fetch() ?: null; }
  elseif ($slug !== '') { $q = db()->prepare($sel . 'p.slug=? ORDER BY p.brand_id IS NULL, p.id DESC LIMIT 1'); $q->execute([$slug]); $p = $q->fetch() ?: null; }
  if ($p) $docs = docs_live((int)$p['id']);
  if ($p && isset($_GET['f'])) {
    $q = db()->prepare("SELECT * FROM docs WHERE id=? AND product_id=? AND done=1"); $q->execute([(int)$_GET['f'], $p['id']]); $f = $q->fetch();
    if ($f && $f['old_at'] === '') doc_send($f);
    // документ заменили: по старой ссылке открываем действующую версию
    if ($f) { $r = (int)$f['root'] ?: (int)$f['id']; $q = db()->prepare("SELECT * FROM docs WHERE root=? AND done=1 AND old_at=''"); $q->execute([$r]); if ($n = $q->fetch()) doc_send($n); }
  }
} catch (Throwable $e) { error_log('izi d: ' . $e->getMessage()); http_response_code(500); }
// Скан QR, который ведёт на документы: сохраняем так же, как инструкцию
$kept = ''; if ($p && $id && !isset($_GET['has']) && !isset($_GET['f'])) try {
  if (!empty($_COOKIE['izi_s'])) { izi_session(); $q = db()->prepare("SELECT id FROM users WHERE id=? AND role='buyer'"); $q->execute([(int)($_SESSION['uid'] ?? 0)]); $uid = (int)$q->fetchColumn(); } else $uid = 0;
  if ($uid) { item_add($uid, (int)$p['id'], '', '', '', true); $kept = '<p class="muted">Сохранено в&nbsp;кабинете. <a class="link" href="/lk/">Открыть кабинет</a></p>'; }
  else { scan_keep((int)$p['id'], '', ''); $kept = '<p class="muted"><a class="link" href="/vhod/">Войдите</a>, и&nbsp;товар сохранится в&nbsp;кабинете.</p>'; }
} catch (Throwable $e) { error_log('izi d scan: ' . $e->getMessage()); }
$links = []; foreach (explode("\n", (string)($p['docs'] ?? '')) as $l) { $c = array_map('trim', explode('|', $l)); if ($c[0] !== '' && preg_match('~^(https?://|/)~', $c[1] ?? '')) $links[] = $c; }
if (isset($_GET['has'])) { header('Content-Type: application/json'); echo json_encode(['n' => count($docs) + count($links)]); exit; }
if (!$p) { if (http_response_code() !== 500) http_response_code(404); $title = 'Товар не найден'; $b = '<h1>Товар не&nbsp;найден</h1><p class="sub2">Проверьте адрес или отсканируйте QR‑код ещё раз. Все инструкции есть в&nbsp;<a class="link" href="/katalog/">каталоге</a>.</p>'; }
else {
  $title = $p['title']; $w = (int)$p['warranty_m']; $rows = '';
  foreach ($docs as $d) $rows .= '<li><a href="/d/?' . $p['id'] . '&amp;f=' . $d['id'] . '" target="_blank" rel="noopener"><b>' . h($d['title']) . '</b><span>' . strtoupper(doc_ext($d['name'])) . ', от ' . date('d.m.Y', strtotime($d['created'])) . '</span></a></li>';
  foreach ($links as $l) $rows .= '<li><a href="' . h($l[1]) . '" target="_blank" rel="noopener"><b>' . h($l[0]) . '</b></a></li>';
  $reg = h('/vhod/?' . http_build_query(['p' => $p['title'], 'i' => 'id-' . $p['id']]));
  $b = '<h1>' . h($p['title']) . '</h1><p class="sub2">' . ($p['company'] ? h($p['company']) . '. ' : '') . 'Инструкция, паспорт и&nbsp;гарантия в&nbsp;одном месте.</p>' . $kept
    . ($p['slug'] !== '' ? '<a class="btn2 acc big2" href="/' . h($p['slug']) . '/">Открыть 3D‑инструкцию</a>' : '')
    . '<section class="panel"><h2>Документы</h2>' . ($rows ? "<ul class=\"dcs\">$rows</ul>" : '<p class="muted">Производитель пока не&nbsp;добавил документы.</p>') . '</section>'
    . ($w ? '<section class="panel"><h2>Гарантия ' . months($w) . '</h2><p>Считается с&nbsp;даты покупки. Чек сохраните: по&nbsp;нему подтверждают дату.</p><a class="btn2 ghost" href="' . $reg . '">Сохранить товар в&nbsp;кабинете</a></section>' : '')
    . (trim((string)$p['care']) !== '' ? '<section class="panel"><h2>Уход</h2><ul class="cr">' . implode('', array_map(fn($x) => '<li>' . h($x) . '</li>', array_filter(array_map('trim', explode("\n", $p['care']))))) . '</ul></section>' : '')
    . ($p['paper'] !== '' ? '<p class="pp">Нужен бумажный экземпляр? Производитель вышлет его бесплатно по&nbsp;запросу: <b>' . h($p['paper']) . '</b></p>' : '');
}
$t = (string)file_get_contents(__DIR__ . '/../dokumenty/index.html');
$t = preg_replace_callback('~<!--doc-->.*?<!--/doc-->~s', fn() => $b, $t); $t = preg_replace_callback('~<title>.*?</title>~s', fn() => '<title>' . h($title) . ': документы | izi</title>', $t);
$t = preg_replace('~<!--demo-->.*?<!--/demo-->~s', '', $t);
header('Content-Type: text/html; charset=utf-8'); echo $t;
