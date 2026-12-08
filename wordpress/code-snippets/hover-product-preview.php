<?php
/**
 * HOVER — 商品前台預覽（草稿／待審／排程商品，在 Next.js 前台看實際樣子）
 *
 * 使用方式（WordPress 後台）：
 * 1. wp-config.php 加入（兩個值與 Vercel 環境變數對應）：
 *      define('HOVER_PREVIEW_SECRET', '一段 32 字以上的隨機字串'); // = Vercel PRODUCT_PREVIEW_SECRET
 *      define('HOVER_FRONTEND_URL', 'https://hoverofficial.com');   // 選填，預設即此網址
 * 2. Code Snippets → Add New → 貼上本檔內容 → Run snippet：Only run in administration area
 *
 * 後台效果：
 * - 商品編輯頁右上「預覽」按鈕 → 改開 Next.js 前台預覽頁
 * - 商品編輯頁右側「HOVER 前台預覽」區塊：前台預覽、複製唯讀分享連結
 * - 商品列表每列多一個「前台預覽」
 *
 * 連結格式：{前台}/product-preview/{ID}?exp={unix秒}&scope={view|publish}&sig={hex}
 * 簽章：hash_hmac('sha256', "product-preview|{ID}|{exp}|{scope}", HOVER_PREVIEW_SECRET)
 * 前台驗證：src/lib/productPreview.ts
 */

if (!defined('ABSPATH')) {
    exit;
}

if (defined('HPP_LOADED')) {
    return;
}
define('HPP_LOADED', true);

const HPP_TTL_PUBLISH = 2 * HOUR_IN_SECONDS;  // 編輯者用（可在預覽頁直接發布）
const HPP_TTL_VIEW    = 7 * DAY_IN_SECONDS;   // 唯讀分享連結

function hpp_secret(): string
{
    return defined('HOVER_PREVIEW_SECRET') ? trim((string) HOVER_PREVIEW_SECRET) : '';
}

function hpp_frontend_url(): string
{
    $url = defined('HOVER_FRONTEND_URL') ? (string) HOVER_FRONTEND_URL : 'https://hoverofficial.com';
    return untrailingslashit($url);
}

/**
 * @param string $scope 'publish'（可發布）或 'view'（唯讀）
 */
function hpp_preview_url(int $product_id, string $scope = 'publish'): string
{
    $secret = hpp_secret();
    if ($secret === '' || $product_id <= 0) {
        return '';
    }
    $scope = $scope === 'view' ? 'view' : 'publish';
    $exp   = time() + ($scope === 'view' ? HPP_TTL_VIEW : HPP_TTL_PUBLISH);
    $sig   = hash_hmac('sha256', "product-preview|{$product_id}|{$exp}|{$scope}", $secret);

    return add_query_arg(
        ['exp' => $exp, 'scope' => $scope, 'sig' => $sig],
        hpp_frontend_url() . '/product-preview/' . $product_id
    );
}

/** 有發布權限 → publish 連結；只有編輯權限 → 唯讀 */
function hpp_scope_for_current_user(): string
{
    return current_user_can('publish_products') ? 'publish' : 'view';
}

// ── 1. 編輯頁右上「預覽」按鈕改指向前台 ────────────────────────────
add_filter('preview_post_link', function ($link, $post) {
    if (!$post || $post->post_type !== 'product') {
        return $link;
    }
    if (!current_user_can('edit_post', $post->ID)) {
        return $link;
    }
    $url = hpp_preview_url((int) $post->ID, hpp_scope_for_current_user());
    return $url !== '' ? $url : $link;
}, 20, 2);

// ── 2. 編輯頁右側說明區塊 ───────────────────────────────────────
add_action('add_meta_boxes', function () {
    add_meta_box(
        'hpp_preview_box',
        'HOVER 前台預覽',
        'hpp_render_meta_box',
        'product',
        'side',
        'high'
    );
});

function hpp_render_meta_box($post): void
{
    if (hpp_secret() === '') {
        echo '<p style="color:#b32d2e;margin:0">尚未設定 <code>HOVER_PREVIEW_SECRET</code>，請在 wp-config.php 加入後再使用前台預覽。</p>';
        return;
    }

    $is_new = $post->post_status === 'auto-draft';
    if ($is_new) {
        echo '<p style="margin:0">請先按「儲存草稿」，再使用前台預覽。</p>';
        return;
    }

    $edit_url  = hpp_preview_url((int) $post->ID, hpp_scope_for_current_user());
    $share_url = hpp_preview_url((int) $post->ID, 'view');
    $published = $post->post_status === 'publish';
    ?>
    <p style="margin-top:0">
        <a href="<?php echo esc_url($edit_url); ?>" target="_blank" rel="noopener" class="button button-primary" style="width:100%;text-align:center">
            在前台預覽
        </a>
    </p>
    <p>
        <button type="button" class="button" id="hpp-copy" data-url="<?php echo esc_attr($share_url); ?>" style="width:100%">
            複製唯讀分享連結（7 天）
        </button>
    </p>
    <p class="description" style="margin-bottom:0">
        預覽顯示的是<strong>已儲存</strong>的內容。
        <?php if ($published) : ?>
            此商品已發布：修改後請先按「更新」再預覽。
        <?php else : ?>
            修改後請先按「儲存草稿」再預覽；確認無誤可直接在預覽頁按「發布上架」。
        <?php endif; ?>
        分享連結只能看、不能發布。
    </p>
    <script>
    (function () {
        var btn = document.getElementById('hpp-copy');
        if (!btn) return;
        btn.addEventListener('click', function () {
            var url = btn.getAttribute('data-url');
            var done = function () {
                var old = btn.textContent;
                btn.textContent = '已複製 ✓';
                setTimeout(function () { btn.textContent = old; }, 1600);
            };
            if (navigator.clipboard) {
                navigator.clipboard.writeText(url).then(done, function () { window.prompt('複製此連結：', url); });
            } else {
                window.prompt('複製此連結：', url);
            }
        });
    })();
    </script>
    <?php
}

// ── 3. 商品列表每列加「前台預覽」 ───────────────────────────────
add_filter('post_row_actions', function ($actions, $post) {
    if ($post->post_type !== 'product' || hpp_secret() === '') {
        return $actions;
    }
    if (!current_user_can('edit_post', $post->ID) || $post->post_status === 'trash') {
        return $actions;
    }
    $url = hpp_preview_url((int) $post->ID, hpp_scope_for_current_user());
    if ($url !== '') {
        $actions['hpp_preview'] = sprintf(
            '<a href="%s" target="_blank" rel="noopener">前台預覽</a>',
            esc_url($url)
        );
    }
    return $actions;
}, 20, 2);
