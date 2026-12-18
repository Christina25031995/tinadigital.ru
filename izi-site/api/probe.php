<?php
header('Content-Type: text/plain');
echo 'php ', PHP_VERSION, "\n";
echo 'pdo_sqlite ', extension_loaded('pdo_sqlite') ? 'yes' : 'no', "\n";
echo 'pdo_mysql ', extension_loaded('pdo_mysql') ? 'yes' : 'no', "\n";
echo 'open_basedir ', ini_get('open_basedir') ? 'set' : 'none', "\n";
$up = dirname(__DIR__, 2);
echo 'parent_of_docroot writable ', is_writable($up) ? 'yes' : 'no', ' name ', basename($up), "\n";
echo 'docroot name ', basename(dirname(__DIR__)), "\n";
echo 'docroot_match ', (realpath($_SERVER['DOCUMENT_ROOT']) === realpath(dirname(__DIR__))) ? 'yes' : 'no', "\n";
echo 'mail ', function_exists('mail') ? 'yes' : 'no', "\n";
