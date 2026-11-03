#!/usr/bin/env bash
# Opens one bump pull request per @fabkho package that has a release newer than the tag web/package.json pins:
# @fabkho/ui (fabkho/ui) and @fabkho/chat (fabkho/chat). Run by .github/workflows/package-bump.yml (weekly), or by hand
# from the repo root.
#
#   .github/scripts/package-bump.sh                 both packages
#   .github/scripts/package-bump.sh @fabkho/chat    only the ones named
#   DRY_RUN=1 .github/scripts/package-bump.sh       a plan for each + the local lockfile change; no push, no pull request
#
# Needs: gh (GH_TOKEN), pnpm, git, node, and a clean working tree. Writes the branch chore/<ui|chat>-bump-<tag> for each
# package; never touches main. Idempotent: a branch that already has a pull request (open or closed) is left alone.
# One package failing does not stop the other; the script then exits 1.
set -euo pipefail

DRY_RUN=${DRY_RUN:-0}

# package        repository
PACKAGES=(
  "@fabkho/ui    fabkho/ui"
  "@fabkho/chat  fabkho/chat"
)

say() { echo "$*"; }

# bump <package> <repo>: runs in its own process (--one below), so `set -e` holds: a failing step ends that
# package's bump and not the other's.
bump() {
  local package=$1 repo=$2 short pin current latest newest branch existing changed notes url
  short=${package#@fabkho/}
  say "== $package ($repo)"

  pin=$(PACKAGE="$package" node -e '
    const p = require("./web/package.json");
    const name = process.env.PACKAGE;
    console.log((p.dependencies || {})[name] || (p.devDependencies || {})[name] || "");
  ')
  case "$pin" in
    "github:$repo#v"*) current=${pin#github:$repo#} ;;
    *) echo "::error::$package must pin a tag (github:$repo#vX.Y.Z), found: '$pin'"; exit 1 ;;
  esac

  # releases/latest skips drafts and pre-releases; a tag without a release is not offered.
  latest=$(gh api "repos/$repo/releases/latest" --jq .tag_name)
  newest=$(printf '%s\n%s\n' "$current" "$latest" | sort -V | tail -1)
  say "pinned $current, latest release $latest"
  if [ "$latest" = "$current" ] || [ "$newest" != "$latest" ]; then
    say "up to date: nothing to bump"
    return 0
  fi

  branch="chore/$short-bump-$latest"
  existing=$(gh pr list --head "$branch" --state all --json number --jq 'length')
  if [ "$existing" != "0" ]; then
    say "a pull request for $branch already exists: nothing to do"
    return 0
  fi

  say "plan: bump $package $current -> $latest on $branch"
  [ "$DRY_RUN" = 1 ] && say "DRY_RUN=1: the pull request is not opened"

  git switch -q -c "$branch" "$START"
  (cd web && pnpm add -E "$package@github:$repo#$latest")

  changed=$(git diff --name-only)
  if [ "$changed" != "$(printf 'web/package.json\nweb/pnpm-lock.yaml')" ]; then
    echo "::error::the bump changed more than web/package.json and web/pnpm-lock.yaml:"
    echo "$changed"
    exit 1
  fi
  git diff -- web/package.json

  notes=$(mktemp)
  {
    echo "Bumps \`$package\` from \`$current\` to \`$latest\`, the newest release of [$repo](https://github.com/$repo/releases/tag/$latest)."
    echo
    echo "Opened by \`.github/workflows/package-bump.yml\` (weekly). The job dispatched the checks of \`ci.yml\` on this branch itself (\`flows=false\`: no Playwright flows), because pull requests made with \`GITHUB_TOKEN\` start no workflow; that run is the CI for this bump."
    echo
    echo "### Release notes from $repo"
    echo
    gh release view "$latest" --repo "$repo" --json body --jq .body || echo "(no release notes)"
  } > "$notes"

  if [ "$DRY_RUN" = 1 ]; then
    say "--- pull request body ---"
    cat "$notes"
    return 0
  fi

  git add web/package.json web/pnpm-lock.yaml
  git -c user.name="github-actions[bot]" \
    -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
    commit -q -m "chore(web): bump $package to $latest"
  git push -q -u origin "$branch"
  url=$(gh pr create --base main --head "$branch" \
    --title "chore(web): bump $package to $latest" --body-file "$notes")
  say "opened $url"
  gh workflow run ci.yml --ref "$branch" -f flows=false
  say "dispatched the checks of ci.yml on $branch (no Playwright flows)"
}

if [ "${1:-}" = --one ]; then
  bump "$2" "$3"
  exit 0
fi

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "::error::the working tree has uncommitted changes; a bump starts from a clean one"
  exit 1
fi
start=$(git rev-parse HEAD)
origin=$(git rev-parse --abbrev-ref HEAD)
[ "$origin" = HEAD ] && origin=$start

# Back to where the run started, whatever happened in a package: the next one branches from the same commit,
# and a dry run leaves no trace (no local branch, no changed manifest).
restore() {
  local current
  current=$(git rev-parse --abbrev-ref HEAD)
  git checkout -q -- web/package.json web/pnpm-lock.yaml
  git switch -q --detach "$start"
  case "$current" in
    chore/*-bump-*) [ "$DRY_RUN" = 1 ] && git branch -q -D "$current" || true ;;
  esac
}

failed=0
for entry in "${PACKAGES[@]}"; do
  read -r package repo <<< "$entry"
  if [ "$#" -gt 0 ] && ! printf '%s\n' "$@" | grep -qx "$package"; then continue; fi
  if ! START=$start DRY_RUN=$DRY_RUN "$0" --one "$package" "$repo"; then
    echo "::error::the $package bump failed"
    failed=1
  fi
  restore
done

[ "$origin" = "$start" ] || git switch -q "$origin"
exit "$failed"
