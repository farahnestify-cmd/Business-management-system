#!/usr/bin/env bash
# Updates Nestify Desk on the hosting to the latest version on GitHub.
#
#   cd ~/public_html/desk.nestify.ps && bash update.sh          (branch main)
#   cd ~/public_html/desk.nestify.ps && bash update.sh <branch> (another branch, to try a change)
#
# 1. Backs up the database to ~/nestify-backups (the last 30 are kept).
# 2. Puts the site in maintenance mode for the few seconds of the update.
# 3. Takes the code from GitHub. .env, storage/ and vendor/ are not tracked, so they stay.
# 4. Installs PHP packages only when composer.lock changed.
# 5. Runs the database migrations and clears the caches, then opens the site again.
set -euo pipefail
cd "$(dirname "$0")"

BRANCH="${1:-main}"
BACKUPS="$HOME/nestify-backups"
COMPOSER="$HOME/bin/composer.phar"

say() { printf '\n\033[1;36m%s\033[0m\n' "$1"; }
fail() { printf '\n\033[1;31mSTOPPED: %s\033[0m\n' "$1"; exit 1; }

[ -f .env ] || fail "No .env here. Run this inside the Nestify Desk folder."
[ -d .git ] || fail "This folder is not connected to GitHub yet (see the setup steps)."

envget() { php -r 'require "vendor/autoload.php"; $e = Dotenv\Dotenv::createArrayBacked(getcwd())->load(); echo $e[$argv[1]] ?? "";' "$1"; }

say "1/5  Backing up the database..."
mkdir -p "$BACKUPS"
FILE="$BACKUPS/desk-$(date +%Y%m%d-%H%M%S).sql.gz"
MYSQL_PWD="$(envget DB_PASSWORD)" mysqldump --single-transaction --routines --no-tablespaces \
    -h "$(envget DB_HOST)" -P "$(envget DB_PORT)" -u "$(envget DB_USERNAME)" "$(envget DB_DATABASE)" | gzip > "$FILE" \
    || fail "The database backup failed; nothing was changed."
[ "$(gzip -dc "$FILE" | tail -1 | grep -c 'Dump completed')" = 1 ] || fail "The backup file is incomplete; nothing was changed."
echo "     $FILE"
ls -1t "$BACKUPS"/desk-*.sql.gz | tail -n +31 | xargs -r rm -f

say "2/5  Maintenance mode on..."
php artisan down --retry=15 >/dev/null || true
trap 'php artisan up >/dev/null 2>&1 || true' EXIT

say "3/5  Taking the latest code ($BRANCH)..."
OLD_LOCK="$(git rev-parse -q --verify HEAD:composer.lock 2>/dev/null || true)"
git fetch --quiet origin "$BRANCH" || fail "Could not reach GitHub."
git reset --quiet --hard FETCH_HEAD
echo "     $(git log -1 --format='%h  %s')"

say "4/5  PHP packages..."
NEW_LOCK="$(git rev-parse -q --verify HEAD:composer.lock)"
if [ "$OLD_LOCK" != "$NEW_LOCK" ] || [ ! -f vendor/autoload.php ]; then
    if [ ! -f "$COMPOSER" ]; then
        mkdir -p "$HOME/bin"
        php -r "copy('https://getcomposer.org/installer', '$HOME/bin/composer-setup.php');"
        php "$HOME/bin/composer-setup.php" --quiet --install-dir="$HOME/bin" --filename=composer.phar
        rm -f "$HOME/bin/composer-setup.php"
    fi
    php "$COMPOSER" install --no-dev --optimize-autoloader --no-interaction --no-progress
else
    echo "     unchanged"
fi

say "5/5  Database changes and caches..."
php artisan migrate --force
php artisan optimize:clear >/dev/null

php artisan up >/dev/null
trap - EXIT
printf '\n\033[1;32mDone: the site is up to date (%s).\033[0m\n' "$(git log -1 --format=%h)"
echo "If anything is wrong, the database backup from just before is: $FILE"
