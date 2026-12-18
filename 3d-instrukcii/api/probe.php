<?php
header('Content-Type: text/plain');
echo 'php ', PHP_VERSION, "\n";
echo 'pdo_sqlite ', extension_loaded('pdo_sqlite') ? 'yes' : 'no', "\n";
echo 'pdo_mysql ', extension_loaded('pdo_mysql') ? 'yes' : 'no', "\n";
echo 'open_basedir ', ini_get('open_basedir') ? 'set' : 'none', "\n";
$up = dirname(__DIR__, 3);
echo 'up3 writable ', is_writable($up) ? 'yes' : 'no', ' name ', basename($up), "\n";
echo 'up2 name ', basename(dirname(__DIR__, 2)), "\n";
echo 'docroot_is_up2 ', (realpath($_SERVER['DOCUMENT_ROOT']) === realpath(dirname(__DIR__, 2))) ? 'yes' : 'no', "\n";
