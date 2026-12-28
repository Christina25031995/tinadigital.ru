<?php
// Постоянный адрес для QR на коробке: /q/?12 → актуальная версия инструкции товара №12. Серийный номер: /q/?12&sn=AB-1
require __DIR__ . '/../api/store.php';
$id = (int)strtok($_SERVER['QUERY_STRING'] ?? '', '&'); $to = '/katalog/';
try { $q = db()->prepare('SELECT slug FROM products WHERE id=?'); $q->execute([$id]); $s = preg_replace('/[^a-z0-9-]/', '', (string)$q->fetchColumn()); if ($s !== '' && hold_get($s)) { header('Cache-Control: no-store'); header("Location: /q/stop.php?i=$s", true, 302); exit; } if ($s !== '') $to = "/$s/?qr=$id"; elseif ($id && docs_live($id)) $to = "/d/?$id"; } catch (Throwable $e) { error_log('izi q: ' . $e->getMessage()); }
$sn = preg_replace('/[^A-Za-z0-9-]/', '', (string)($_GET['sn'] ?? '')); if ($sn !== '' && $to !== '/katalog/' && $to[1] . $to[2] !== 'd/') $to .= '&sn=' . substr($sn, 0, 40);
header('Cache-Control: no-store'); header('Location: ' . $to, true, 302);
