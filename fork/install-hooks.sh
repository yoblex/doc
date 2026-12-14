#!/usr/bin/env bash
# Installs the fork's pre-push hook into this clone. The installed hook runs
# fork/hooks/pre-push of the checked-out tree and refuses the push when that
# file is missing, so a checkout without fork/ cannot push unchecked.
#   fork/install-hooks.sh
set -eu

hooks=$(git rev-parse --path-format=absolute --git-common-dir)/hooks
mkdir -p "$hooks"
cat > "$hooks/pre-push" <<'EOF'
#!/bin/sh
root=$(git rev-parse --show-toplevel) || exit 1
if [ ! -x "$root/fork/hooks/pre-push" ]; then
  echo "pre-push: fork/hooks/pre-push is not in this checkout, push refused" >&2
  exit 1
fi
exec "$root/fork/hooks/pre-push" "$@"
EOF
chmod +x "$hooks/pre-push"
echo "installed $hooks/pre-push"

private=$(git rev-parse --path-format=absolute --git-common-dir)/info/leak-patterns
if [ ! -f "$private" ]; then
  echo "now create $private: one regex per line for what must never be pushed"
fi
