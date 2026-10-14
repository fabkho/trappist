#!/usr/bin/env bash
# The Supabase stack a CI job runs against, on any runner (docs/CI.md, "Runners").
#
#   ci-stack.sh prepare   copy supabase/ to $RUNNER_TEMP/ci-supabase under the project id
#                         `trappist-ci` and ports 583xx instead of 543xx, and point the CLI at it
#                         (SUPABASE_WORKDIR, in GITHUB_ENV). On the owner's Mac the dev stack
#                         (`trappist`, 54321 ...) and other worktrees' stacks run at the same
#                         time: a job must never start, stop or reset those. A stack left by a
#                         killed job (same project id) is removed first.
#   ci-stack.sh stop      remove this job's stack and its volumes.
#
# Hosted runners use the same project id and ports, so a job is the same everywhere.
set -euo pipefail

workdir="${RUNNER_TEMP:?}/ci-supabase"

case "${1:-}" in
  prepare)
    rm -rf "$workdir"
    mkdir -p "$workdir"
    cp -R supabase "$workdir/supabase"
    sed -i.bak -E \
      -e 's/^project_id = .*/project_id = "trappist-ci"/' \
      -e 's/(^|[^0-9])543([0-9]{2})([^0-9]|$)/\1583\2\3/' \
      "$workdir/supabase/config.toml"
    rm -f "$workdir/supabase/config.toml.bak"
    echo "SUPABASE_WORKDIR=$workdir" >> "${GITHUB_ENV:?}"
    SUPABASE_WORKDIR="$workdir" supabase stop --no-backup > /dev/null 2>&1 || true
    ;;
  stop)
    SUPABASE_WORKDIR="$workdir" supabase stop --no-backup > /dev/null 2>&1 || true
    # a job killed before `prepare` finished leaves containers under the project id
    docker ps -aq --filter "name=_trappist-ci" | xargs -r docker rm -f > /dev/null 2>&1 || true
    docker volume ls -q --filter "name=_trappist-ci" | xargs -r docker volume rm > /dev/null 2>&1 || true
    ;;
  *)
    echo "usage: ci-stack.sh prepare|stop" >&2
    exit 2
    ;;
esac
