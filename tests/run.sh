#!/bin/bash
set -euo pipefail
export WP_CHAT_SECRET=$(openssl rand -hex 32)
export WP_ORIGIN=http://127.0.0.1:8188
export DATABASE_URL=postgres://postgres:disposable@localhost:5432/postgres?sslmode=disable
export TEST_PASSWORD=$(openssl rand -hex 16)
export COMPOSE_FILE=tests/compose.yml
export COMPOSE_PROJECT_NAME=cw-test-$$
trap 'if [[ -n "${server:-}" ]]; then kill "$server" || true; fi; docker compose down -v' EXIT
docker compose up -d --wait
"$1" wp-chat &
server=$!
curl -fsS --retry 30 --retry-all-errors --retry-delay 1 http://127.0.0.1:8000/health
curl -fsSL --retry 30 --retry-all-errors --retry-delay 1 "$WP_ORIGIN/wp-admin/install.php" >/dev/null
docker compose run --rm -T --entrypoint sh -e TEST_PASSWORD -e WP_ORIGIN cli -ec '
  wp core install --url="$WP_ORIGIN" --title=Community --admin_user=moderator --admin_password="$TEST_PASSWORD" --admin_email=mod@example.org --skip-email
  wp user create member member@example.org --role=subscriber --user_pass="$TEST_PASSWORD" --display_name="小满"
  wp plugin activate centrifugo-wordpress
  wp post create --post_type=page --post_status=publish --post_title=Chat --post_content="[centrifugo_chat]" --porcelain > /tmp/page
  wp option update show_on_front page
  wp option update page_on_front "$(cat /tmp/page)"
'
for iteration in 1 2 3; do node tests/browser.mjs; docker compose exec -T pg psql -U postgres -c "TRUNCATE chat_reports,chat_messages,chat_users RESTART IDENTITY CASCADE" -c "UPDATE chat_room SET pin=NULL,locked=false" -c "INSERT INTO chat_room DEFAULT VALUES ON CONFLICT DO NOTHING"; done
