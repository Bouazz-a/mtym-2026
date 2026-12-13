#!/usr/bin/env bash
# Imports a main-site dump into the jury platform.
#
#   scripts/import-dump.sh path/to/dump.sql     # plain pg_dump output
#   scripts/import-dump.sh path/to/dump.dump    # pg_dump -Fc
#
# By default, the finale: the reports, presentations and syntheses of the
# teams whose status is FINALIST (backend/scripts/import-teams.ts). The
# qualifiers' import, refused once the finale has started:
#
#   … --qualifs                                 # teams, reports, presentations
#   … --qualifs --reports final|intermediate    # force one report type; by
#                                               # default each team × problem
#                                               # gets its final report, else
#                                               # its intermediate one
#
# The dump is loaded into a throwaway database (mainsite_import) next to
# the platform's own, the teams are copied over by backend/scripts/
# import-teams.ts, and the throwaway database is dropped again — the only
# data kept is what the import copies (teams, member names, report and
# presentation keys).
set -euo pipefail

DUMP="${1:?usage: scripts/import-dump.sh <dump.sql|dump.dump> [--qualifs [--reports auto|final|intermediate]]}"
IMPORT_SCOPE=NATIONAL
REPORT_MODE=AUTO
if [[ "${2:-}" == "--qualifs" ]]; then
  IMPORT_SCOPE=QUALIFS
  if [[ "${3:-}" == "--reports" ]]; then
    case "${4:-}" in
      auto) REPORT_MODE=AUTO ;;
      final) REPORT_MODE=FINAL ;;
      intermediate) REPORT_MODE=INTERMEDIATE ;;
      *) echo "--reports expects auto, final or intermediate" >&2; exit 1 ;;
    esac
  elif [[ -n "${3:-}" ]]; then
    echo "Unknown option: $3 (after --qualifs, only --reports)" >&2; exit 1
  fi
elif [[ -n "${2:-}" ]]; then
  echo "Unknown option: $2 (the finale is imported by default; --qualifs for the qualifiers)" >&2; exit 1
fi
[[ -f "$DUMP" ]] || { echo "No such file: $DUMP" >&2; exit 1; }
DUMP="$(cd "$(dirname "$DUMP")" && pwd)/$(basename "$DUMP")"

cd "$(dirname "$0")/.."
set -a; source ./.env; set +a
SRC_DB=mainsite_import

# psql / pg_restore run in a one-off container of the db image: the dump
# comes from pg_dump 18, whose \restrict lines older host clients reject.
# Compose's "Container … Created" progress lines are filtered out.
pg() {
  docker compose run --rm -T --no-deps \
    -e PGPASSWORD="$POSTGRES_PASSWORD" -e PGOPTIONS="-c client_min_messages=warning" \
    db "$@" -h db -U "$POSTGRES_USER" 2> >(grep -v '^ *Container ' >&2)
}
drop_source() {
  pg psql -q -d "$POSTGRES_DB" -c "DROP DATABASE IF EXISTS $SRC_DB"
}

echo "Loading $(basename "$DUMP") into $SRC_DB…"
drop_source
pg psql -q -v ON_ERROR_STOP=1 -d "$POSTGRES_DB" -c "CREATE DATABASE $SRC_DB"
trap drop_source EXIT

# Piped, not redirected: `compose run -T` doesn't forward a file on stdin.
case "$DUMP" in
  *.dump) cat "$DUMP" | pg pg_restore --no-owner --no-privileges -d "$SRC_DB" ;;
  *)      cat "$DUMP" | pg psql -q -v ON_ERROR_STOP=1 -d "$SRC_DB" > /dev/null ;;
esac

echo "Importing ($( [[ $IMPORT_SCOPE == NATIONAL ]] && echo "finale" || echo "qualifiers"))…"
(cd backend && IMPORT_SCOPE=$IMPORT_SCOPE REPORT_MODE=$REPORT_MODE npm run --silent import:teams)
