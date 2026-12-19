#!/usr/bin/env bash
# Run only in the next-branch deploy job, with the verified main artifact in main/.
set -euo pipefail

cd main
test -s 404.html
test -s pagefind/pagefind-entry.json
test -d _astro
test ! -e introduce.html
grep -Fq 'https://developer.hitokoto.cn/' index.html
grep -Fq 'googletagmanager.com' introduce/index.html

# SSH passes its command through a remote shell. Accept only simple absolute paths.
target=${SSH_TARGET%/}
release=$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT
if [[ ! $target =~ ^(/[a-zA-Z0-9_][a-zA-Z0-9_.-]*)+$ ||
      ! $release =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]]; then
  echo 'Invalid release name or SSH_TARGET' >&2
  exit 1
fi
dir=$target.releases/$release
manifest=$RUNNER_TEMP/main.sha256
find . -type f -print0 | xargs -0 sha256sum > "$manifest"

: "${SSH_KNOWN_HOSTS:?Missing pinned host key}" "${SSH_PRIVATE_KEY:?Missing deployment key}"
eval "$(ssh-agent -s)" >/dev/null
trap 'ssh-agent -k >/dev/null' EXIT
ssh-add -q - <<< "$SSH_PRIVATE_KEY"
unset SSH_PRIVATE_KEY
printf '%s\n' "$SSH_KNOWN_HOSTS" > "$RUNNER_TEMP/known_hosts"
remote=(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes
  -o "UserKnownHostsFile=$RUNNER_TEMP/known_hosts"
  -p "$SSH_REMOTE_PORT" -l "${SSH_REMOTE_USER:?}" -- "${SSH_REMOTE_HOST:?}")

# Fail closed on an unprepared host. Never overwrite a legacy directory in place.
tar -cf - . | "${remote[@]}" "
  set -eu
  test -L '$target' && test -d '$target' || { echo 'Prepare the live symlink first' >&2; exit 1; }
  mkdir -p '$target.releases'
  mkdir '$dir'
  tar -xf - -C '$dir'
"

# Verify every file before replacing the live symlink on the same filesystem.
"${remote[@]}" "
  set -eu
  cd '$dir'
  sha256sum --quiet -c -
  test -L '$target'
  ln -s '$dir' '$dir.link'
  mv -Tf '$dir.link' '$target'
" < "$manifest"
