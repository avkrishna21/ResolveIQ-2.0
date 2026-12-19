#!/bin/sh
set -eu

export PORT="${PORT:-8080}"

# Substitute only PORT; preserve Nginx variables such as $host and $scheme.
envsubst '${PORT}' \
  < /etc/nginx/templates/default.conf.template \
  > /etc/nginx/conf.d/default.conf

nginx -t

exec /usr/bin/supervisord -n -c /etc/supervisor/conf.d/resolveiq.conf
