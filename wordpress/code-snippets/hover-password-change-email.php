<?php
/**
 * HOVER — 關閉 WordPress 預設「密碼已變更」通知信
 *
 * WP 預設信（主旨「《HOVER》通知：密碼已變更」）會露出後台網址與管理員信箱。
 * 改由前台 Next.js 寄送 HOVER 版「HOVER｜密碼已成功變更」（src/lib/passwordChangedMail.ts）。
 *
 * Code Snippets → Add New → 貼上 → Run snippet everywhere → 啟用
 */

if (!defined('ABSPATH')) {
    exit;
}

add_filter('send_password_change_email', '__return_false');
