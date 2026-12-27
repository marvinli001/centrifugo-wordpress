<?php
/**
 * Plugin Name: Centrifugo WordPress
 * Description: A single members-only text and emoji room. Use [centrifugo_chat] or the floating launcher.
 * Version: 0.2.1
 * Requires PHP: 8.1
 * Requires at least: 6.4
 * License: GPL-2.0-or-later
 */

namespace CentrifugoWordPress;

defined( 'ABSPATH' ) || exit;

function configured(): bool {
    if ( ! defined( 'WP_CHAT_SECRET' ) || ! defined( 'WP_CHAT_URL' ) || strlen( trim( WP_CHAT_SECRET ) ) < 32 ) {
        return false;
    }
    return (bool) preg_match( '~^(?:https://[a-z0-9.-]+|http://(?:localhost|127\.0\.0\.1))(?::[0-9]+)?$~iD', WP_CHAT_URL );
}

function origin(): string {
    $url = wp_parse_url( home_url() );
    return $url['scheme'] . '://' . $url['host'] . ( isset( $url['port'] ) ? ':' . $url['port'] : '' );
}

function base64url( string $data ): string {
    return rtrim( strtr( base64_encode( $data ), '+/', '-_' ), '=' );
}

function sign( int $uid, string $audience, array $claims ): string {
    $now = time();
    $payload = array(
        'sub' => (string) $uid,
        'iss' => origin(),
        'aud' => $audience,
        'iat' => $now,
        'exp' => $now + 120,
    ) + $claims;
    $input = base64url( '{"alg":"HS256","typ":"JWT"}' ) . '.' . base64url( wp_json_encode( $payload, JSON_UNESCAPED_UNICODE ) );
    return $input . '.' . base64url( hash_hmac( 'sha256', $input, WP_CHAT_SECRET, true ) );
}

function can_chat(): bool {
    $user = wp_get_current_user();
    return $user->exists() && ! empty( $user->roles ) && empty( $user->spam ) &&
        ! get_user_meta( $user->ID, '_wp_chat_blocked', true ) &&
        (bool) apply_filters( 'centrifugo_chat_allowed', true, $user );
}

function issue_token(): \WP_REST_Response {
    $user = wp_get_current_user();
    $admin = current_user_can( 'manage_options' );
    $name = trim( wp_strip_all_tags( $user->display_name, true ) );
    if ( ! $name || is_email( $name ) ) {
        $name = '用户 ' . $user->ID;
    }
    $badge = $admin ? '管理员' : apply_filters( 'centrifugo_chat_badge', '', $user );
    $profile = array(
        'name'    => wp_html_excerpt( $name, 48 ),
        'badge'   => wp_html_excerpt( sanitize_text_field( $badge ), 16 ),
        'admin'   => $admin,
        'newUser' => strtotime( $user->user_registered . ' UTC' ) > time() - DAY_IN_SECONDS,
    );
    $response = new \WP_REST_Response( array(
        'token' => sign( $user->ID, 'wp-chat', $profile ),
        'user'  => (string) $user->ID,
        'admin' => $admin,
    ) );
    $response->header( 'Cache-Control', 'private, no-store' );
    return $response;
}

add_action( 'rest_api_init', function () {
    register_rest_route( 'centrifugo/v1', '/token', array(
        'methods'             => 'POST',
        'callback'            => __NAMESPACE__ . '\\issue_token',
        'permission_callback' => static function () {
            return configured() && wp_get_session_token() !== '' && can_chat();
        },
    ) );
} );

// A ban plugin can call do_action( 'centrifugo_chat_block', $uid, true ) and false on restoration.
function sync_access( int $uid, bool $blocked ): void {
    if ( ! configured() || $uid < 1 ) {
        return;
    }
    $token = sign( $uid, 'wp-access', array( 'blocked' => $blocked ) );
    $result = wp_remote_post( WP_CHAT_URL . '/v1/access', array(
        'headers'     => array( 'Authorization' => 'Bearer ' . $token, 'Content-Type' => 'application/json' ),
        'body'        => '{}',
        'timeout'     => 3,
        'redirection' => 0,
    ) );
    if ( is_wp_error( $result ) || 200 !== wp_remote_retrieve_response_code( $result ) ) {
        if ( ! wp_next_scheduled( 'centrifugo_chat_retry', array( $uid ) ) ) {
            wp_schedule_single_event( time() + 60, 'centrifugo_chat_retry', array( $uid ) );
        }
    }
}

add_action( 'centrifugo_chat_retry', static function ( $uid ) {
    sync_access( $uid, ! get_userdata( $uid ) || (bool) get_user_meta( $uid, '_wp_chat_blocked', true ) );
} );
add_action( 'centrifugo_chat_block', static function ( $uid, $blocked ) {
    update_user_meta( $uid, '_wp_chat_blocked', (int) $blocked );
    sync_access( $uid, (bool) $blocked );
}, 10, 2 );
add_action( 'deleted_user', static function ( $uid ) {
    sync_access( $uid, true );
} );

add_action( 'admin_notices', static function () {
    if ( current_user_can( 'manage_options' ) && ! configured() ) {
        echo '<div class="notice notice-warning"><p>Centrifugo WordPress · 请在 wp-config.php 配置 WP_CHAT_URL 和 WP_CHAT_SECRET。</p></div>';
    }
} );

function mount( bool $drawer ): string {
    if ( ! configured() || ! can_chat() || is_admin() || is_feed() ) {
        return '';
    }
    $assets = plugin_dir_url( __FILE__ ) . 'dist/';
    wp_enqueue_script( 'centrifugo-wordpress', $assets . 'chat.js', array(), '0.2.1', true );
    $data = array(
        'endpoint' => rest_url( 'centrifugo/v1/token' ),
        'nonce'    => wp_create_nonce( 'wp_rest' ),
        'server'   => WP_CHAT_URL,
        'css'      => $assets . 'chat.css?ver=0.2.1',
        'drawer'   => $drawer,
    );
    return '<div data-wp-chat="' . esc_attr( wp_json_encode( $data ) ) . '"></div>';
}

add_shortcode( 'centrifugo_chat', static function () {
    if ( ! is_user_logged_in() ) {
        return '<a href="' . esc_url( wp_login_url( get_permalink() ) ) . '">登录后进入交流群</a>';
    }
    return mount( false );
} );
add_action( 'wp_footer', static function () {
    if ( ! wp_script_is( 'centrifugo-wordpress', 'enqueued' ) && apply_filters( 'centrifugo_chat_launcher', true ) ) {
        echo mount( true );
    }
}, 5 );
