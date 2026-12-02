#!/usr/bin/with-contenv bashio
# shellcheck shell=bash
set -e

export PRINTER_HOST="$(bashio::config 'printer_host')"
export PRINTER_PORT="$(bashio::config 'printer_port')"
export PRINTER_NAME="$(bashio::config 'printer_name')"
export PAGE_SIZE="$(bashio::config 'page_size')"
export LP_OPTIONS="$(bashio::config 'lp_options' '')"
export COMPAT_MODE="$(bashio::config 'compat_mode' 'false')"
export THRESHOLD="$(bashio::config 'threshold' '128')"

bashio::log.info "Labeldruck startet – Drucker ${PRINTER_NAME} @ ${PRINTER_HOST}:${PRINTER_PORT}"
if bashio::var.true "${COMPAT_MODE}"; then
    bashio::log.info "Kompatibilitätsmodus: PDF an CUPS"
else
    bashio::log.info "Direktdruck: ZPL (832 x 1680, Schwellwert ${THRESHOLD}) per lp -o raw"
fi
bashio::log.info "Weboberfläche: Seitenleiste (Ingress) oder http://<HA-IP>:8099"

exec python3 /app/app.py
