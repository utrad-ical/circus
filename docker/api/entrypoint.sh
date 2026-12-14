#!/bin/sh
# Entrypoint for the circus-api image.
# Runs under tini (compose `init: true`), then execs the given command
# (`node server.ts` by default).
set -eu

# The host machine's IP address, used by some configuration files
# (e.g., an authentication provider). If not given explicitly, resolve it from
# the `hostmachine` entry (compose `extra_hosts`), if any.
if [ -z "${LOCAL_HOST_IP:-}" ]; then
  LOCAL_HOST_IP=$(getent hosts hostmachine | awk '{ print $1 }' || true)
  export LOCAL_HOST_IP
fi

# Directories under the data directory used by the default configuration
for dir in dicom labels plugin-results plugin-cache downloads logs; do
  mkdir -p "/var/circus/data/$dir"
done

exec "$@"
