#!/bin/bash
# Pull-based deploy, run by jedforge-deploy.timer every few minutes. Replaces Railway's
# auto-deploy-on-merge. The repo is public, so no credentials are needed on this host.
#
# Deploys origin/main only once EVERY check run on that commit has succeeded (the branch is
# protected, so main only moves via a PR whose checks passed; this is a second gate against a
# red push-run). On a failed health check it rolls back to the previous image.
set -euo pipefail
REPO_DIR=/opt/jedforge/repo
OWNER_REPO=jedmond1971/taskforge
COMPOSE=(docker compose --env-file /opt/jedforge/.env -f "$REPO_DIR/deploy/selfhost/docker-compose.yml")

# Disk hygiene. Each build leaves the previous image untagged and adds build cache, and
# nothing removed either: on 2026-12-18 they reached 57 GB of a 60 GB disk, the build
# failed with "no space left on device", and Postgres (same disk) crashed until the disk
# was grown. Below MIN_FREE_GB we clean up first and refuse to build if that is not
# enough, because a build that fills the disk takes the database down with it.
MIN_FREE_GB=15
free_gb() { df --output=avail -BG /var/lib/containerd | tail -1 | tr -dc '0-9'; }
cleanup() {
  # Untagged images only: jedforge-app:latest and :prev (the rollback image) are tagged,
  # and so are the db/garage/cloudflared images, so none of them is touched.
  docker image prune -f >/dev/null || true
  docker builder prune -f --max-used-space 10GB >/dev/null || true
}

# The whole run is one function, called on the last line: bash parses it completely before
# running it, so the git reset below can rewrite this file (a deploy that changes deploy.sh)
# without the running copy reading the new file from the old byte offset.
main() {
cd "$REPO_DIR"
git fetch -q origin main
SHA=$(git rev-parse origin/main)
DEPLOYED=$(cat /opt/jedforge/.deployed-sha 2>/dev/null || true)
[ "$SHA" = "$DEPLOYED" ] && exit 0

checks=$(curl -fsS "https://api.github.com/repos/$OWNER_REPO/commits/$SHA/check-runs?per_page=100")
total=$(jq '.total_count' <<<"$checks")
bad=$(jq '[.check_runs[] | select(.status != "completed" or (.conclusion != "success" and .conclusion != "skipped"))] | length' <<<"$checks")
if [ "$total" -eq 0 ] || [ "$bad" -ne 0 ]; then
  echo "deploy: $SHA not ready (checks: $total, not green: $bad); will retry"
  exit 0
fi

if [ "$(free_gb)" -lt "$MIN_FREE_GB" ]; then
  echo "deploy: only $(free_gb) GB free, cleaning up before the build"
  cleanup
fi
if [ "$(free_gb)" -lt "$MIN_FREE_GB" ]; then
  echo "deploy: only $(free_gb) GB free after cleanup (need $MIN_FREE_GB); not building $SHA" >&2
  exit 1
fi

echo "deploy: building $SHA"
docker tag jedforge-app:latest jedforge-app:prev 2>/dev/null || true
git reset -q --hard "$SHA"
"${COMPOSE[@]}" build app
"${COMPOSE[@]}" up -d

for _ in $(seq 1 40); do
  state=$(docker inspect -f '{{.State.Health.Status}}' jedforge-app-1 2>/dev/null || echo none)
  if [ "$state" = healthy ]; then
    echo "$SHA" > /opt/jedforge/.deployed-sha
    echo "deploy: $SHA live"
    cleanup
    echo "deploy: $(free_gb) GB free after cleanup"
    exit 0
  fi
  sleep 5
done

echo "deploy: $SHA failed its health check, rolling back" >&2
if docker image inspect jedforge-app:prev >/dev/null 2>&1; then
  docker tag jedforge-app:prev jedforge-app:latest
  "${COMPOSE[@]}" up -d --no-build app
fi
exit 1
}

main "$@"
exit $?
