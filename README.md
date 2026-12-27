# Centrifugo WordPress

A single, members-only chat room for WordPress. Text, Unicode emoji, public replies and mentions. No attachments, URL previews, DMs, user-created channels, external fonts or analytics. Chinese interface, desktop drawer, mobile full screen and an optional inline room. Admins can pin and remove posts, moderate reports, mute, ban, or pause sending.

## Install

1. Run the [matching Centrifugo fork](https://github.com/marvinli001/centrifugo/tree/wordpress) in `wp-chat` mode. Use a separate service origin with HTTPS and WebSocket upgrade support. Allow only your canonical WordPress origin. Use separate secrets and databases for different sites.
2. Add these lines above the stop-editing line in wp-config.php. Set the matching environment variable in PHP. Generate it with `openssl rand -hex 32`. Never put the secret in HTML, public files or source control.

```php
define( 'WP_CHAT_URL', 'https://chat.example.org' );
define( 'WP_CHAT_SECRET', getenv( 'WP_CHAT_SECRET' ) );
```

3. Install the ZIP from [Releases](https://github.com/marvinli001/centrifugo-wordpress/releases), activate the plugin and sign in. It adds a floating launcher to pages with wp_footer. Put `[centrifugo_chat]` on a page and add the page to your site menu for an inline room. To disable the launcher, use `add_filter( 'centrifugo_chat_launcher', '__return_false' );`.
4. Exclude authenticated pages and the token route from shared caches. Permit the chat HTTPS and WSS origins in connect-src. The chat origin must not receive parent-domain WordPress cookies. Use host-only cookies or a separate domain.

## Access and privacy

WordPress authenticates a same-origin REST POST with the login cookie and REST nonce. A two-minute HS256 token identifies the account to the independent server. Only numeric user ID, display name, badge, administrator and new-account flags are shared. Do not put private data in display names or badges. Disable any site feature that substitutes email addresses for display names. The backend keeps messages for 30 days and retains moderation records separately. Mentions insert public text only. All signed-in members can read recent history. Admin actions require manage_options.

Integrate membership labels through the filter `centrifugo_chat_badge` (string, WP_User). The `centrifugo_chat_allowed` filter (bool, WP_User) gates token issuance. Logout and filter changes take effect at token renewal, with a short disconnect grace period. For immediate site bans call `do_action( 'centrifugo_chat_block', $user_id, true );` from your server-side ban hook, and pass false to restore access. Deletion also triggers a block. If delivery fails, the plugin retries via WP-Cron. Chat-only bans are separate.

## Build

Use Node 24 and zip. Run `npm ci && ./package.sh`. The installable file is dist/centrifugo-wordpress.zip. With Docker Compose, Chrome, PHP and an absolute path to a built backend, run `bash tests/run.sh /path/to/centrifugo`. The test needs free local ports 8188, 8000 and 5432.

GPL-2.0-or-later. Free [Arc UI v2](https://uiarc.dev/license) registry sources under src/arc use MIT. Adaptations scope foundation and component styles, keep portals inside the shadow root, and render initials only. Third-party notices are included in the distribution.

## Daily message limits

Requires the companion server wp-v0.2.0 or later. Update the server first. Under 群管理 → 每日发言上限 set a default for each account or specify an individual WordPress UID. Open 发言上限 on a message to prefill that UID. A personal rule wins, including 0 for unlimited. 恢复默认 removes the personal rule. All accounts, including administrators, start unlimited. Successful posts count until Beijing midnight, even if revoked. Failed sends do not count. Lowering a limit takes effect immediately without resetting today’s usage.
