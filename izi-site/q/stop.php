<?php
// Инструкция снята с публикации. /q/stop.php?i=gril → что видит покупатель, &has=1 → ответ для открытой 3D-инструкции.
declare(strict_types=1);
require __DIR__ . '/../api/store.php';
function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
header('X-Content-Type-Options: nosniff'); header('X-Robots-Tag: noindex'); header('Cache-Control: no-store');
$slug = preg_replace('/[^a-z0-9-]/', '', substr((string)($_GET['i'] ?? ''), 0, 60)); $hold = null; $title = '';
try { $hold = hold_get($slug); $title = instr_title($slug); } catch (Throwable $e) { error_log('izi stop: ' . $e->getMessage()); }
if (isset($_GET['has'])) { header('Access-Control-Allow-Origin: *'); header('Content-Type: application/json'); echo json_encode(['hold' => (bool)$hold]); exit; }
if (!$hold) { header('Location: ' . ($title !== '' ? "/$slug/" : '/katalog/'), true, 302); exit; }
$b = '<h1>Остановитесь</h1><p class="sub2">В&nbsp;этой инструкции нашли ошибку, поэтому мы&nbsp;временно её&nbsp;закрыли.</p>'
  . '<section class="panel"><h2>Что не&nbsp;так</h2><p>' . h($hold['note']) . '</p></section>'
  . '<section class="panel"><h2>Что делать</h2><p>Не&nbsp;продолжайте сборку или регулировку. Если уже закончили, пока не&nbsp;пользуйтесь товаром.</p><p>Если скачали PDF, по&nbsp;нему тоже не&nbsp;собирайте: там та&nbsp;же ошибка.</p><p>Отсканируйте этот&nbsp;же QR‑код позже. Когда исправим, откроется новая версия.</p></section>';
$t = (string)file_get_contents(__DIR__ . '/../dokumenty/index.html');
$t = preg_replace_callback('~<!--doc-->.*?<!--/doc-->~s', fn() => $b, $t); $t = preg_replace('~<title>.*?</title>~s', '<title>Инструкция временно снята | izi</title>', $t);
$t = preg_replace('~<!--demo-->.*?<!--/demo-->~s', '', $t);
header('Content-Type: text/html; charset=utf-8'); echo $t;
