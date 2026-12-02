#!/bin/bash
# DB e2e baru + server lokal baru + uji browser
cd "$(dirname "$0")/.."
P="psql -h /tmp -p 5433 -U postgres"
$P -qc "drop database if exists e2e" -c "create database e2e" 2>/dev/null
$P -d e2e -q -v ON_ERROR_STOP=1 -f supabase/schema.sql >/dev/null
pkill -f server-lokal; sleep 0.3
(PGDB=e2e GOOGLE_PALSU=1 FMEA_CACHE_MS=500 node tools/server-lokal.js > /tmp/srv.log 2>&1 &); sleep 1.5
NODE_PATH=/opt/npm-tools/node_modules timeout 400 node uji/e2e.js
