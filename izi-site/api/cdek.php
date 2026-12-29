<?php
// izi: отправка деталей через СДЭК. Договор и ключи у производителя, отправление создаётся от его имени.
// Секретный ключ хранится зашифрованным, наружу не отдаётся никогда.
declare(strict_types=1);

function cdek_schema(PDO $p): void {
  $p->exec("CREATE TABLE IF NOT EXISTS ship(user_id INTEGER PRIMARY KEY, cdek_id TEXT DEFAULT '', cdek_secret TEXT DEFAULT '', test INTEGER DEFAULT 0, tariff INTEGER DEFAULT 136,
    from_city TEXT DEFAULT '', from_point TEXT DEFAULT '', from_addr TEXT DEFAULT '', token TEXT DEFAULT '', token_exp INTEGER DEFAULT 0)");
}
function cdek_key(): string {
  $f = data_dir() . '/cdek.key';
  if (!is_file($f)) { file_put_contents($f, random_bytes(32), LOCK_EX); @chmod($f, 0600); }
  $k = (string)file_get_contents($f); if (strlen($k) !== 32) throw new RuntimeException('ключ шифрования повреждён'); return $k;
}
function cdek_enc(string $s): string { $iv = random_bytes(12); $c = openssl_encrypt($s, 'aes-256-gcm', cdek_key(), OPENSSL_RAW_DATA, $iv, $tag); return base64_encode($iv . $tag . $c); }
function cdek_dec(string $s): string { $b = base64_decode($s, true); if ($b === false || strlen($b) < 29) return ''; $r = openssl_decrypt(substr($b, 28), 'aes-256-gcm', cdek_key(), OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16)); return $r === false ? '' : $r; }

function cdek_http(string $method, string $url, array $headers = [], ?string $body = null): array {
  if (function_exists('curl_init')) {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_HTTPHEADER => $headers, CURLOPT_FOLLOWLOCATION => false]);
    if ($body !== null) curl_setopt($c, CURLOPT_POSTFIELDS, $body);
    $r = curl_exec($c); $code = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    return [$r === false ? 0 : $code, $r === false ? '' : (string)$r];
  }
  $ctx = stream_context_create(['http' => ['method' => $method, 'header' => implode("\r\n", $headers), 'content' => $body ?? '', 'timeout' => 20, 'ignore_errors' => true]]);
  $r = @file_get_contents($url, false, $ctx); $code = 0;
  foreach ($http_response_header ?? [] as $h) if (preg_match('~^HTTP/\S+ (\d+)~', $h, $m)) $code = (int)$m[1];
  return [$r === false ? 0 : $code, $r === false ? '' : (string)$r];
}
function cdek_base(array $sh): string { return (int)$sh['test'] ? 'https://api.edu.cdek.ru/v2' : 'https://api.cdek.ru/v2'; }
function cdek_ship(int $uid): ?array { $q = db()->prepare("SELECT * FROM ship WHERE user_id=? AND cdek_id<>''"); $q->execute([$uid]); return $q->fetch() ?: null; }
function cdek_token(array $sh): ?string {
  if ($sh['token'] !== '' && (int)$sh['token_exp'] > time() + 60) { $t = cdek_dec($sh['token']); if ($t !== '') return $t; }
  [$code, $r] = cdek_http('POST', cdek_base($sh) . '/oauth/token', ['Content-Type: application/x-www-form-urlencoded'], http_build_query(['grant_type' => 'client_credentials', 'client_id' => $sh['cdek_id'], 'client_secret' => cdek_dec($sh['cdek_secret'])]));
  $j = json_decode($r, true); if ($code !== 200 || empty($j['access_token'])) return null;
  db()->prepare('UPDATE ship SET token=?, token_exp=? WHERE user_id=?')->execute([cdek_enc($j['access_token']), time() + (int)($j['expires_in'] ?? 3000), $sh['user_id']]);
  return $j['access_token'];
}
// Запрос к СДЭК. Возвращает [код, разобранный ответ]; null вместо ответа, если ключи не подошли.
function cdek_call(array $sh, string $method, string $path, ?array $json = null): array {
  $t = cdek_token($sh); if ($t === null) return [401, null];
  [$code, $r] = cdek_http($method, cdek_base($sh) . $path, array_merge(['Authorization: Bearer ' . $t], $json !== null ? ['Content-Type: application/json'] : []), $json !== null ? json_encode($json, JSON_UNESCAPED_UNICODE) : null);
  return [$code, json_decode($r, true)];
}
function cdek_errors($j): string {
  $m = [];
  foreach (($j['requests'] ?? []) as $r) foreach (($r['errors'] ?? []) as $e) $m[] = (string)($e['message'] ?? '');
  foreach (($j['errors'] ?? []) as $e) $m[] = (string)($e['message'] ?? '');
  return s(implode('; ', array_unique(array_filter($m))), 300);
}
// Пункты СДЭК в городе. $need: is_handout (выдают) или is_reception (принимают).
function cdek_points(array $sh, string $city, string $need): ?array {
  [$code, $c] = cdek_call($sh, 'GET', '/location/cities?country_codes=RU&size=5&city=' . rawurlencode($city));
  if ($c === null) return null; if ($code !== 200 || empty($c[0]['code'])) return [];
  [$code, $p] = cdek_call($sh, 'GET', '/deliverypoints?type=PVZ&city_code=' . (int)$c[0]['code']);
  if ($code !== 200 || !is_array($p)) return [];
  $out = [];
  foreach ($p as $x) if (!empty($x[$need]) && ($x['status'] ?? 'ACTIVE') === 'ACTIVE') $out[] = ['code' => (string)$x['code'], 'addr' => s($x['location']['address'] ?? '', 160), 'time' => s($x['work_time'] ?? '', 120)];
  usort($out, fn($a, $b) => strcmp($a['addr'], $b['addr'])); return array_slice($out, 0, 400);
}
// Что можно показать производителю о его подключении
function cdek_public(?array $sh): array {
  if (!$sh) return ['on' => false];
  return ['on' => true, 'ready' => $sh['from_point'] !== '', 'id' => mb_substr($sh['cdek_id'], 0, 4) . '…', 'test' => (bool)$sh['test'], 'tariff' => (int)$sh['tariff'], 'from_city' => $sh['from_city'], 'from_point' => $sh['from_point'], 'from_addr' => $sh['from_addr']];
}
function cdek_brand(): array { $u = need('brand'); if (!(int)$u['approved']) err('Кабинет ещё не открыт', 403); return $u; }
// Заявка, которая принадлежит товару этого производителя
function cdek_request(int $id, int $brand): array {
  $q = db()->prepare('SELECT r.* FROM requests r JOIN items i ON i.id=r.item_id JOIN products p ON p.id=i.product_id WHERE r.id=? AND p.brand_id=?'); $q->execute([$id, $brand]);
  $r = $q->fetch(); if (!$r) err('Заявка не найдена', 404); return $r;
}

function cdek_api(string $a, string $method): void {
  switch ($a) {
    case 'ship_save': {
      if ($method !== 'POST') err('Только POST', 405);
      $u = cdek_brand(); $b = body(); $old = cdek_ship((int)$u['id']);
      $id = s($b['id'] ?? '', 80); $sec = trim((string)($b['secret'] ?? ''));
      if (!empty($b['off'])) { db()->prepare('DELETE FROM ship WHERE user_id=?')->execute([$u['id']]); out(['ok' => true, 'ship' => ['on' => false]]); }
      if ($id === '') { if ($old) $id = $old['cdek_id']; else err('Впишите идентификатор ключа'); }
      if ($sec === '' && (!$old || $old['cdek_id'] !== $id)) err('Впишите пароль от ключа');
      if (strlen($sec) > 200) err('Слишком длинный пароль');
      $tariff = (int)($b['tariff'] ?? 136); if ($tariff < 1 || $tariff > 9999) $tariff = 136;
      $sh = ['user_id' => (int)$u['id'], 'cdek_id' => $id, 'cdek_secret' => $sec !== '' ? cdek_enc($sec) : $old['cdek_secret'], 'test' => empty($b['test']) ? 0 : 1, 'tariff' => $tariff, 'token' => '', 'token_exp' => 0,
             'from_city' => s($b['from_city'] ?? '', 80), 'from_point' => preg_match('/^[A-Za-z0-9_-]{2,20}$/', (string)($b['from_point'] ?? '')) ? (string)$b['from_point'] : '', 'from_addr' => s($b['from_addr'] ?? '', 200)];
      db()->prepare('INSERT INTO ship(user_id,cdek_id,cdek_secret,test,tariff,from_city,from_point,from_addr,token,token_exp) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET cdek_id=excluded.cdek_id,cdek_secret=excluded.cdek_secret,test=excluded.test,tariff=excluded.tariff,from_city=excluded.from_city,from_point=excluded.from_point,from_addr=excluded.from_addr,token=\'\',token_exp=0')
        ->execute([$sh['user_id'], $sh['cdek_id'], $sh['cdek_secret'], $sh['test'], $sh['tariff'], $sh['from_city'], $sh['from_point'], $sh['from_addr'], '', 0]);
      if (cdek_token($sh) === null) { if ($old) db()->prepare('UPDATE ship SET cdek_id=?,cdek_secret=?,test=? WHERE user_id=?')->execute([$old['cdek_id'], $old['cdek_secret'], $old['test'], $u['id']]); else db()->prepare('DELETE FROM ship WHERE user_id=?')->execute([$u['id']]); err('СДЭК не принял ключи. Проверьте идентификатор, пароль и режим.'); }
      out(['ok' => true, 'ship' => cdek_public(cdek_ship((int)$u['id']))]);
    }
    case 'ship_points': {
      $u = cdek_brand(); $sh = cdek_ship((int)$u['id']); if (!$sh) err('Сначала подключите ключи СДЭК');
      $city = s($_GET['city'] ?? '', 80); if (mb_strlen($city) < 2) err('Укажите город');
      $p = cdek_points($sh, $city, 'is_reception'); if ($p === null) err('СДЭК не принял ключи'); out(['ok' => true, 'points' => $p]);
    }
    case 'cdek_points': {
      // Покупатель выбирает пункт из списка СДЭК, если производитель товара подключил ключи.
      $u = need('buyer'); if (!limit('cdekp', 40)) err('Слишком много запросов, попробуйте позже', 429);
      $city = s($_GET['city'] ?? '', 80);
      $q = db()->prepare('SELECT p.brand_id FROM items i JOIN products p ON p.id=i.product_id WHERE i.id=? AND i.user_id=?'); $q->execute([(int)($_GET['item'] ?? 0), $u['id']]);
      $sh = cdek_ship((int)$q->fetchColumn()); if (!$sh || $sh['from_point'] === '' || mb_strlen($city) < 2) out(['ok' => true, 'on' => false, 'points' => []]);
      $p = cdek_points($sh, $city, 'is_handout'); out(['ok' => true, 'on' => $p !== null, 'points' => $p ?? []]);
    }
    case 'cdek_create': {
      if ($method !== 'POST') err('Только POST', 405);
      $u = cdek_brand(); $b = body(); $sh = cdek_ship((int)$u['id']); if (!$sh || $sh['from_point'] === '') err('Сначала подключите СДЭК и выберите пункт отправки');
      $r = cdek_request((int)($b['id'] ?? 0), (int)$u['id']);
      if (($r['way'] ?? '') !== 'cdek' || ($r['point'] ?? '') === '') err('Покупатель не выбрал пункт из списка СДЭК. Оформите отправку вручную.');
      $uuid = (string)($r['cdek_uuid'] ?? '');
      if ($uuid === '') {
        if ((string)$r['track'] !== '') err('У заявки уже есть трек-номер');
        $w = (int)($b['weight'] ?? 0); if ($w < 1 || $w > 30000) err('Укажите вес посылки в граммах');
        $dim = []; foreach (['length' => 'l', 'width' => 'w', 'height' => 'h'] as $k => $f) { $v = (int)($b[$f] ?? 0); if ($v > 0 && $v <= 150) $dim[$k] = $v; }
        $qty = max(1, (int)$r['qty']);
        $order = ['type' => 1, 'number' => 'izi-' . $r['id'], 'tariff_code' => (int)$sh['tariff'], 'shipment_point' => $sh['from_point'], 'delivery_point' => $r['point'],
          'recipient' => ['name' => $r['fio'], 'phones' => [['number' => $r['phone']]]],
          'packages' => [['number' => '1', 'weight' => $w] + $dim + ['items' => [['name' => s($r['part'], 100), 'ware_key' => 'izi-' . $r['id'], 'payment' => ['value' => 0], 'cost' => 0, 'weight' => max(1, intdiv($w, $qty)), 'amount' => $qty]]]]];
        [$code, $j] = cdek_call($sh, 'POST', '/orders', $order);
        if ($j === null) err('СДЭК не принял ключи. Проверьте подключение.');
        $uuid = (string)($j['entity']['uuid'] ?? ''); if ($uuid === '') err('СДЭК не создал отправление: ' . (cdek_errors($j) ?: 'код ' . $code));
        db()->prepare('UPDATE requests SET cdek_uuid=? WHERE id=?')->execute([$uuid, $r['id']]);
      }
      // СДЭК проверяет заказ не сразу: спрашиваем номер несколько раз
      for ($i = 0; $i < 5; $i++) {
        usleep($i ? 1500000 : 800000); [$code, $j] = cdek_call($sh, 'GET', '/orders/' . rawurlencode($uuid));
        $bad = false; foreach (($j['requests'] ?? []) as $x) if (($x['type'] ?? '') === 'CREATE' && ($x['state'] ?? '') === 'INVALID') $bad = true;
        if ($bad) { db()->prepare("UPDATE requests SET cdek_uuid='' WHERE id=?")->execute([$r['id']]); err('СДЭК не принял отправление: ' . (cdek_errors($j) ?: 'проверьте данные')); }
        $num = (string)($j['entity']['cdek_number'] ?? '');
        if ($num !== '') { db()->prepare("UPDATE requests SET track=?, status=CASE WHEN status='new' THEN 'sent' ELSE status END WHERE id=?")->execute([$num, $r['id']]); out(['ok' => true, 'track' => $num]); }
      }
      out(['ok' => true, 'pending' => true]);
    }
    case 'cdek_label': {
      $u = cdek_brand(); $sh = cdek_ship((int)$u['id']); $r = cdek_request((int)($_GET['id'] ?? 0), (int)$u['id']);
      $fail = function (string $m) { header('Content-Type: text/plain; charset=utf-8'); http_response_code(502); echo $m; exit; };
      if (!$sh || ($r['cdek_uuid'] ?? '') === '') $fail('У этой заявки нет отправления СДЭК.');
      [$code, $j] = cdek_call($sh, 'POST', '/print/barcodes', ['orders' => [['order_uuid' => $r['cdek_uuid']]], 'format' => 'A6']);
      $pu = (string)($j['entity']['uuid'] ?? ''); if ($pu === '') $fail('СДЭК не сформировал наклейку: ' . (cdek_errors($j) ?: 'код ' . $code));
      $url = '';
      for ($i = 0; $i < 7 && $url === ''; $i++) { usleep(1300000); [$code, $j] = cdek_call($sh, 'GET', '/print/barcodes/' . rawurlencode($pu)); $url = (string)($j['entity']['url'] ?? ''); }
      if ($url === '' || strpos($url, cdek_base($sh) . '/') !== 0) $fail('Наклейка ещё готовится. Обновите страницу через минуту.');
      [$code, $pdf] = cdek_http('GET', $url, ['Authorization: Bearer ' . cdek_token($sh)]);
      if ($code !== 200 || substr($pdf, 0, 4) !== '%PDF') $fail('Не удалось получить наклейку. Попробуйте ещё раз.');
      header('Content-Type: application/pdf'); header('Content-Disposition: inline; filename="cdek-' . preg_replace('/\D/', '', (string)$r['track']) . '.pdf"'); echo $pdf; exit;
    }
  }
  err('Неизвестное действие', 404);
}
