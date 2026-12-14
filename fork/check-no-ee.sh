#!/usr/bin/env bash
# Checks that Docmost Enterprise code has not come back into the fork:
# no ee folders, no ee submodule, no imports or requires of ee code.
#   fork/check-no-ee.sh [commit]   default HEAD
set -u

rev=${1:-HEAD}
status=0

for dir in apps/client/src/ee apps/server/src/ee packages/ee; do
  if git cat-file -e "$rev:$dir" 2>/dev/null; then
    echo "check-no-ee: $dir is in $rev"
    status=1
  fi
done

if git cat-file -e "$rev:.gitmodules" 2>/dev/null &&
  git show "$rev:.gitmodules" | grep -nE 'ee([/"]|$)'; then
  echo "check-no-ee: .gitmodules points at the ee submodule"
  status=1
fi

ee_ref="@/ee/|@docmost/ee|['\"](\\./|\\.\\./)+ee/"
if git grep -nE "$ee_ref" "$rev" -- apps packages; then
  echo "check-no-ee: the lines above refer to ee code"
  status=1
fi

if [ "$status" = 0 ]; then
  echo "check-no-ee: ok"
fi
exit "$status"
