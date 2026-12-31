<?php
/**
 * HOVER — 首頁主圖輪播（Hero Studio）
 *
 * 使用方式（WordPress 後台）：
 * 1. Code Snippets → Add New → 貼上本檔
 * 2. Run snippet：Everywhere → 啟用
 * 3. 左側選單「HOVER 首頁主圖」
 *
 * 每張 slide 可選「圖片」或「影片」呈現。
 * 影片改為媒體庫上傳（上限 85MB；支援 MP4／WebM／MOV／M4V 等常見格式）。
 * 圖片支援桌機／手機分開上傳與強制裁切預覽（桌機 21:9、手機 3:4）。
 * 比例對齊前台 HoverHero：桌機高度＝螢幕高−選單（常見螢幕約 2.1～2.5:1）、手機高度＝78vh（約 3:4），
 * 圖片 object-fit: cover、靠上對齊；後台縮圖與即時預覽用同樣規則，所見即前台。
 *
 * REST API（給 Next.js）：
 * GET /wp-json/hover/v1/hero
 */

if (!defined('ABSPATH')) {
    exit;
}

if (defined('HHS_LOADED')) {
    return;
}
define('HHS_LOADED', true);

const HHS_OPTION = 'hover_hero_v1';
/** 首頁主圖影片上傳上限（bytes） */
const HHS_VIDEO_MAX_BYTES = 85 * 1024 * 1024;

/**
 * 允許的影片副檔名 → MIME
 * 前台自動播放建議優先用 H.264 MP4；其餘格式依瀏覽器支援度而定。
 */
function hhs_video_mime_map(): array
{
    return [
        'mp4'  => 'video/mp4',
        'm4v'  => 'video/x-m4v',
        'mov'  => 'video/quicktime',
        'webm' => 'video/webm',
        'ogv'  => 'video/ogg',
        'ogg'  => 'video/ogg',
        'avi'  => 'video/avi',
        'mpeg' => 'video/mpeg',
        'mpg'  => 'video/mpeg',
        '3gp'  => 'video/3gpp',
        '3g2'  => 'video/3gpp2',
    ];
}

function hhs_php_upload_cap_bytes(): int
{
    $upload = wp_convert_hr_to_bytes((string) ini_get('upload_max_filesize'));
    $post   = wp_convert_hr_to_bytes((string) ini_get('post_max_size'));
    $caps   = array_filter([(int) $upload, (int) $post]);
    return $caps ? (int) min($caps) : 0;
}

/** WP 媒體上傳上限至少拉到 85MB（仍受 PHP ini 實際上限限制） */
add_filter('upload_size_limit', function ($size) {
    $want = HHS_VIDEO_MAX_BYTES;
    $php  = hhs_php_upload_cap_bytes();
    $base = max((int) $size, $want);
    if ($php > 0) {
        return (int) min($base, $php);
    }
    return $base;
});

/** 放寬常見影片 MIME，避免媒體庫拒收 MOV／WebM 等 */
add_filter('upload_mimes', function ($mimes) {
    foreach (hhs_video_mime_map() as $ext => $type) {
        $mimes[$ext] = $type;
    }
    return $mimes;
});

add_filter('wp_check_filetype_and_ext', function ($data, $file, $filename, $mimes) {
    $ext = strtolower(pathinfo((string) $filename, PATHINFO_EXTENSION));
    $map = hhs_video_mime_map();
    if ($ext !== '' && isset($map[$ext])) {
        $data['ext']  = $ext;
        $data['type'] = $map[$ext];
        if (empty($data['proper_filename'])) {
            $data['proper_filename'] = $filename;
        }
    }
    return $data;
}, 10, 4);

/** 硬性擋超過 85MB 的影片（即使主機允許更大）；不做轉碼、不降畫質 */
add_filter('wp_handle_upload_prefilter', function ($file) {
    $name = (string) ($file['name'] ?? '');
    $type = strtolower((string) ($file['type'] ?? ''));
    $ext  = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    $map  = hhs_video_mime_map();
    $is_video = str_starts_with($type, 'video/') || isset($map[$ext]);
    if (!$is_video) {
        return $file;
    }
    $size = (int) ($file['size'] ?? 0);
    if ($size > HHS_VIDEO_MAX_BYTES) {
        $file['error'] = sprintf(
            '影片超過 %dMB 上限（目前 %.1fMB）。系統不會轉碼降畫質，請改用體積較小的原始檔再上傳。',
            (int) round(HHS_VIDEO_MAX_BYTES / 1048576),
            $size / 1048576
        );
    }
    return $file;
});

/**
 * 影片一律保留原始檔：不經 Jetpack Photon／Site Accelerator 改寫。
 * （Photon 的 quality／w 參數只適用圖片，誤套到影片會損畫質或無法播放。）
 */
function hhs_is_video_url(string $url): bool
{
    $path = (string) (parse_url($url, PHP_URL_PATH) ?: '');
    $ext  = strtolower(pathinfo($path, PATHINFO_EXTENSION));
    return $ext !== '' && isset(hhs_video_mime_map()[$ext]);
}

add_filter('jetpack_photon_skip_for_url', function ($skip, $url) {
    if (is_string($url) && hhs_is_video_url($url)) {
        return true;
    }
    return $skip;
}, 10, 2);

add_filter('jetpack_photon_skip_image', function ($skip, $src) {
    if (is_string($src) && hhs_is_video_url($src)) {
        return true;
    }
    return $skip;
}, 10, 2);

/** 媒體庫上傳器顯示／套用 85MB 上限 */
add_filter('plupload_default_settings', function ($settings) {
    $php = hhs_php_upload_cap_bytes();
    $max = HHS_VIDEO_MAX_BYTES;
    if ($php > 0) {
        $max = min($max, $php);
    }
    if (!isset($settings['filters']) || !is_array($settings['filters'])) {
        $settings['filters'] = [];
    }
    $settings['filters']['max_file_size'] = $max . 'b';
    return $settings;
});

add_action('admin_menu', function () {
    if (!current_user_can('manage_options')) {
        return;
    }
    add_menu_page(
        'HOVER 首頁主圖',
        'HOVER 首頁主圖',
        'manage_options',
        'hhs',
        'hhs_render_page',
        'dashicons-images-alt2',
        57
    );
}, 99);

add_action('admin_enqueue_scripts', function ($hook) {
    if ($hook !== 'toplevel_page_hhs') {
        return;
    }
    wp_enqueue_media();
});

add_action('admin_footer', 'hhs_admin_footer_script');

add_action('rest_api_init', function () {
    register_rest_route('hover/v1', '/hero', [
        'methods'             => 'GET',
        'callback'            => 'hhs_rest_hero',
        'permission_callback' => '__return_true',
    ]);
});

function hhs_default_slide(string $id = 'hero-1'): array
{
    return [
        'id'        => $id,
        'enabled'   => true,
        'mediaType' => 'image', // image | video
        'image'     => [
            'url' => '',
            'alt' => 'HOVER',
        ],
        /** 手機版主圖；空白時前台沿用桌機 image */
        'imageMobile' => [
            'url' => '',
            'alt' => 'HOVER',
        ],
        'video' => [
            'url' => '',
        ],
        'link' => [
            'href' => '/products',
        ],
        'cta' => [
            'label' => 'SHOP NOW',
            'show'  => true,
        ],
    ];
}

function hhs_defaults(): array
{
    return [
        'enabled'    => true,
        'version'    => '1',
        'autoplayMs' => 5000,
        'slides'     => [hhs_default_slide()],
    ];
}

function hhs_sanitize_url(string $url): string
{
    $url = trim($url);
    if ($url === '' || $url === '#') {
        return $url;
    }
    if (str_starts_with($url, '/')) {
        return sanitize_text_field($url);
    }
    return esc_url_raw($url);
}

function hhs_slide_has_media(array $slide): bool
{
    $type = $slide['mediaType'] ?? 'image';
    if ($type === 'video') {
        return !empty($slide['video']['url']);
    }
    return !empty($slide['image']['url']);
}

function hhs_normalize_slide(array $slide, int $index): array
{
    $d = hhs_default_slide('hero-' . ($index + 1));

    $image       = $slide['image'] ?? [];
    $imageMobile = $slide['imageMobile'] ?? ($slide['image_mobile'] ?? []);
    $video       = $slide['video'] ?? [];
    $link        = $slide['link'] ?? [];
    $cta         = $slide['cta'] ?? [];
    $type        = sanitize_text_field($slide['mediaType'] ?? $d['mediaType']);
    if (!in_array($type, ['image', 'video'], true)) {
        $type = 'image';
    }

    $desktopAlt = sanitize_text_field($image['alt'] ?? $d['image']['alt']) ?: $d['image']['alt'];
    $mobileAlt  = sanitize_text_field($imageMobile['alt'] ?? '') ?: $desktopAlt;

    return [
        'id'        => sanitize_text_field($slide['id'] ?? $d['id']) ?: $d['id'],
        'enabled'   => !isset($slide['enabled']) || !empty($slide['enabled']),
        'mediaType' => $type,
        'image'     => [
            'url' => esc_url_raw($image['url'] ?? ''),
            'alt' => $desktopAlt,
        ],
        'imageMobile' => [
            'url' => esc_url_raw($imageMobile['url'] ?? ''),
            'alt' => $mobileAlt,
        ],
        'video' => [
            'url' => esc_url_raw($video['url'] ?? ''),
        ],
        'link' => [
            'href' => hhs_sanitize_url($link['href'] ?? $d['link']['href']) ?: $d['link']['href'],
        ],
        'cta' => [
            'label' => sanitize_text_field($cta['label'] ?? $d['cta']['label']) ?: $d['cta']['label'],
            'show'  => !isset($cta['show']) || !empty($cta['show']),
        ],
    ];
}

function hhs_normalize(array $data): array
{
    $d = hhs_defaults();

    $data['enabled']    = !empty($data['enabled']);
    $data['version']    = sanitize_text_field($data['version'] ?? $d['version']) ?: $d['version'];
    $data['autoplayMs'] = max(2000, min(15000, intval($data['autoplayMs'] ?? $d['autoplayMs'])));

    $slides = [];
    if (!empty($data['slides']) && is_array($data['slides'])) {
        foreach ($data['slides'] as $i => $slide) {
            if (!is_array($slide)) {
                continue;
            }
            $normalized = hhs_normalize_slide($slide, $i);
            if (hhs_slide_has_media($normalized)) {
                $slides[] = $normalized;
            }
        }
    }

    $data['slides'] = $slides ?: $d['slides'];

    return $data;
}

function hhs_get_settings(): array
{
    $saved = get_option(HHS_OPTION, []);
    if (!is_array($saved)) {
        $saved = [];
    }
    return hhs_normalize(array_replace_recursive(hhs_defaults(), $saved));
}

function hhs_save_from_post(): ?array
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || empty($_POST['hhs_act'])) {
        return null;
    }
    if (!wp_verify_nonce($_POST['hhs_nonce'] ?? '', 'hhs_save')) {
        return ['ok' => false, 'msg' => '安全驗證失敗，請重新整理後再試。'];
    }
    if (!current_user_can('manage_options')) {
        return ['ok' => false, 'msg' => '權限不足。'];
    }

    $act = sanitize_text_field($_POST['hhs_act']);
    if ($act === 'reset') {
        delete_option(HHS_OPTION);
        return ['ok' => true, 'msg' => '已還原為預設主圖設定。'];
    }

    if ($act !== 'save') {
        return null;
    }

    $raw = json_decode(wp_unslash($_POST['hhs_payload'] ?? ''), true);
    if (!is_array($raw)) {
        return ['ok' => false, 'msg' => '資料格式錯誤。'];
    }

    $normalized = hhs_normalize($raw);
    update_option(HHS_OPTION, $normalized, false);

    return ['ok' => true, 'msg' => '首頁主圖已儲存。'];
}

function hhs_rest_hero(): WP_REST_Response
{
    return new WP_REST_Response([
        'ok'   => true,
        'hero' => hhs_get_settings(),
    ], 200);
}

function hhs_active_count(array $s): int
{
    $n = 0;
    foreach ($s['slides'] as $slide) {
        if (!empty($slide['enabled']) && hhs_slide_has_media($slide)) {
            $n++;
        }
    }
    return $n;
}

function hhs_render_page(): void
{
    if (!current_user_can('manage_options')) {
        wp_die('權限不足');
    }

    $flash = hhs_save_from_post();
    $s = hhs_get_settings();
    $api_url = rest_url('hover/v1/hero');
    $active_n = hhs_active_count($s);
    $php_cap = hhs_php_upload_cap_bytes();
    $wp_cap = (int) wp_max_upload_size();
    $want_mb = (int) round(HHS_VIDEO_MAX_BYTES / 1048576);
    $php_ok = $php_cap <= 0 || $php_cap >= HHS_VIDEO_MAX_BYTES;
    ?>
    <div class="wrap hover-hero-admin">
        <div class="hhs-shell">
            <div class="hhs-topbar">
                <div>
                    <h1>HOVER 首頁主圖</h1>
                    <p class="description">管理首頁 Hero 輪播：每張可選圖片或上傳影片（上限 <?php echo (int) $want_mb; ?>MB）、分別設定桌機／手機主圖（強制裁切預覽），並設定連結與 CTA。前台支援自動輪播與拖曳切換。儲存後約 1 分鐘內同步至 Next.js。</p>
                </div>
                <div class="hhs-topbar-actions">
                    <span class="hhs-status <?php echo !empty($s['enabled']) && $active_n ? 'is-live' : ''; ?>">
                        <?php echo !empty($s['enabled']) && $active_n ? "上線中 · {$active_n} 張" : '未上線'; ?>
                    </span>
                    <button type="submit" form="hhs-form" class="button button-primary button-hero">儲存設定</button>
                </div>
            </div>

            <?php if ($flash) : ?>
                <div class="notice <?php echo $flash['ok'] ? 'notice-success' : 'notice-error'; ?> is-dismissible">
                    <p><?php echo esc_html($flash['msg']); ?></p>
                </div>
            <?php endif; ?>

            <?php if (!$php_ok) : ?>
                <div class="notice notice-error">
                    <p>
                        主機 PHP 上傳上限目前為
                        <strong><?php echo esc_html(size_format($php_cap)); ?></strong>
                        （upload_max_filesize／post_max_size），低於影片需求
                        <strong><?php echo (int) $want_mb; ?>MB</strong>。
                        請在 Bluehost MultiPHP INI 將兩者至少調到 <?php echo (int) $want_mb; ?>M，否則大檔會上傳失敗。
                        目前 WordPress 可見上限：<?php echo esc_html(size_format(max(0, $wp_cap))); ?>。
                    </p>
                </div>
            <?php else : ?>
                <div class="notice notice-info inline">
                    <p>
                        影片上傳上限 <strong><?php echo (int) $want_mb; ?>MB</strong>｜
                        <strong>保留原始畫質、不做轉碼壓縮</strong>｜
                        支援 MP4、WebM、MOV、M4V、OGV、MPEG、3GP 等｜
                        建議 H.264／AAC 的 <strong>MP4</strong>（相容性最好）。
                        目前主機可上傳約 <?php echo esc_html(size_format(max(0, $wp_cap))); ?>。
                    </p>
                </div>
            <?php endif; ?>

            <div class="hhs-api-pill">
                <span class="dashicons dashicons-rest-api"></span>
                <span>REST API</span>
                <code><?php echo esc_html($api_url); ?></code>
            </div>

            <form id="hhs-form" method="post">
                <?php wp_nonce_field('hhs_save', 'hhs_nonce'); ?>
                <input type="hidden" name="hhs_act" value="save">
                <input type="hidden" name="hhs_payload" id="hhs-payload" value="">

                <div class="hhs-layout">
                    <div class="hhs-main">
                        <div class="hhs-card">
                            <div class="hhs-card-head"><h2>輪播設定</h2></div>
                            <div class="hhs-card-body hhs-grid-2">
                                <label class="hhs-switch hhs-span-2">
                                    <input type="checkbox" data-field="enabled" <?php checked(!empty($s['enabled'])); ?>>
                                    <span class="hhs-switch-ui"></span>
                                    <span class="hhs-switch-label">啟用首頁主圖輪播</span>
                                </label>
                                <div class="hhs-field">
                                    <label class="hhs-label">自動輪播間隔（毫秒）</label>
                                    <input type="number" min="2000" max="15000" step="500" data-field="autoplayMs" value="<?php echo esc_attr($s['autoplayMs']); ?>">
                                    <p class="description">建議 4000–6000。訪客拖曳後會暫停數秒。</p>
                                </div>
                                <div class="hhs-field">
                                    <label class="hhs-label">版本代號</label>
                                    <input type="text" class="regular-text" data-field="version" value="<?php echo esc_attr($s['version']); ?>">
                                    <p class="description">變更代號可協助追蹤不同版次內容。</p>
                                </div>
                            </div>
                        </div>

                        <div class="hhs-card">
                            <div class="hhs-card-head">
                                <h2>輪播內容</h2>
                                <button type="button" class="button button-secondary" id="hhs-add-slide">＋ 新增一張</button>
                            </div>
                            <div class="hhs-card-body">
                                <div id="hhs-slides-list" class="hhs-slides"></div>
                                <p class="description hhs-empty-hint" id="hhs-empty-hint">至少需一張有圖片或影片的 slide 才會在前台顯示。</p>
                            </div>
                        </div>
                    </div>

                    <aside class="hhs-preview">
                        <div class="hhs-card hhs-preview-card">
                            <div class="hhs-card-head">
                                <div>
                                    <h2>即時預覽</h2>
                                    <p class="description" style="margin:4px 0 0">對齊前台桌機／手機裁切比例</p>
                                </div>
                                <div class="hhs-preview-tabs" role="tablist">
                                    <button type="button" class="hhs-preview-tab is-on" data-preview-mode="desktop">桌機</button>
                                    <button type="button" class="hhs-preview-tab" data-preview-mode="mobile">手機</button>
                                </div>
                            </div>
                            <div class="hhs-preview-body">
                                <div class="hhs-mock-hero is-desktop" id="hhs-live-preview" data-mode="desktop"></div>
                                <p class="hhs-preview-ratio" id="hhs-preview-ratio">桌機預覽 · 21:9</p>
                                <p class="hhs-preview-hint" id="hhs-preview-hint"></p>
                            </div>
                            <div class="hhs-preview-foot">
                                <span id="hhs-preview-dots"></span>
                            </div>
                        </div>
                    </aside>
                </div>
            </form>

            <form method="post" class="hhs-reset-form" onsubmit="return confirm('確定還原為預設主圖？');">
                <?php wp_nonce_field('hhs_save', 'hhs_nonce'); ?>
                <input type="hidden" name="hhs_act" value="reset">
                <button type="submit" class="button">還原預設</button>
            </form>
        </div>
    </div>
    <?php
    hhs_print_admin_styles();
}

function hhs_print_admin_styles(): void
{
    ?>
    <style>
        .hover-hero-admin .hhs-shell { margin-top: 8px; max-width: 1180px; }
        .hover-hero-admin .hhs-topbar {
            display: flex; align-items: flex-start; justify-content: space-between;
            gap: 16px; margin-bottom: 16px;
        }
        .hover-hero-admin .hhs-topbar h1 { margin: 0 0 6px; }
        .hover-hero-admin .hhs-topbar-actions {
            display: flex; gap: 10px; align-items: center; flex-shrink: 0;
        }
        .hover-hero-admin .hhs-status {
            display: inline-flex; align-items: center; gap: 6px;
            padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600;
            background: #f0f0f1; color: #646970;
        }
        .hover-hero-admin .hhs-status.is-live { background: #edf7f1; color: #1a6847; }
        .hover-hero-admin .hhs-status.is-live::before {
            content: ""; width: 8px; height: 8px; border-radius: 50%; background: #2a514d;
        }
        .hover-hero-admin .hhs-api-pill {
            display: inline-flex; align-items: center; gap: 8px;
            background: #fff; border: 1px solid #dcdcde; border-radius: 999px;
            padding: 8px 14px; margin-bottom: 16px; font-size: 12px; color: #646970;
        }
        .hover-hero-admin .hhs-api-pill code {
            font-size: 11px; background: #f6f7f7; padding: 2px 8px; border-radius: 999px;
        }
        .hover-hero-admin .hhs-layout {
            display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start;
        }
        .hover-hero-admin .hhs-card {
            background: #fff; border: 1px solid #dcdcde; border-radius: 8px;
            box-shadow: 0 1px 2px rgba(0,0,0,.04); overflow: hidden; margin-bottom: 16px;
        }
        .hover-hero-admin .hhs-card-head {
            display: flex; align-items: center; justify-content: space-between; gap: 10px;
            padding: 14px 18px; border-bottom: 1px solid #f0f0f1;
        }
        .hover-hero-admin .hhs-card-head h2 { margin: 0; font-size: 14px; font-weight: 700; }
        .hover-hero-admin .hhs-card-body { padding: 18px; }
        .hover-hero-admin .hhs-grid-2 {
            display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px;
        }
        .hover-hero-admin .hhs-span-2 { grid-column: 1 / -1; }
        .hover-hero-admin .hhs-field { display: flex; flex-direction: column; gap: 6px; }
        .hover-hero-admin .hhs-label { font-weight: 600; font-size: 13px; }
        .hover-hero-admin .hhs-switch {
            display: inline-flex; align-items: center; gap: 12px; cursor: pointer; user-select: none;
        }
        .hover-hero-admin .hhs-switch input { position: absolute; opacity: 0; pointer-events: none; }
        .hover-hero-admin .hhs-switch-ui {
            width: 44px; height: 24px; border-radius: 999px; background: #c3c4c7; position: relative; transition: .2s;
        }
        .hover-hero-admin .hhs-switch-ui::after {
            content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px;
            border-radius: 50%; background: #fff; transition: .2s; box-shadow: 0 1px 3px rgba(0,0,0,.2);
        }
        .hover-hero-admin .hhs-switch input:checked + .hhs-switch-ui { background: #2a514d; }
        .hover-hero-admin .hhs-switch input:checked + .hhs-switch-ui::after { transform: translateX(20px); }
        .hover-hero-admin .hhs-switch-label { font-weight: 600; font-size: 13px; }
        .hover-hero-admin .hhs-slides { display: flex; flex-direction: column; gap: 14px; }
        .hover-hero-admin .hhs-slide {
            border: 1px solid #dcdcde; border-radius: 8px; background: #fcfcfd; overflow: hidden;
        }
        .hover-hero-admin .hhs-slide-head {
            display: flex; align-items: center; justify-content: space-between; gap: 8px;
            padding: 10px 14px; background: #f6f7f7; border-bottom: 1px solid #eef2f6;
        }
        .hover-hero-admin .hhs-slide-title { font-size: 13px; font-weight: 700; color: #202223; }
        .hover-hero-admin .hhs-slide-actions { display: flex; gap: 4px; flex-wrap: wrap; }
        .hover-hero-admin .hhs-slide-body {
            display: grid; grid-template-columns: 1fr; gap: 14px; padding: 14px;
        }
        .hover-hero-admin .hhs-media-row {
            display: grid; grid-template-columns: 1fr 1fr; gap: 12px;
        }
        .hover-hero-admin .hhs-media-col { min-width: 0; }
        .hover-hero-admin .hhs-media-col-label {
            display: block; font-size: 12px; font-weight: 700; color: #1d2327; margin-bottom: 6px;
        }
        .hover-hero-admin .hhs-media-col-label span {
            font-weight: 500; color: #646970; margin-left: 4px;
        }
        .hover-hero-admin .hhs-thumb {
            position: relative; aspect-ratio: 21/9; border-radius: 6px; border: 1px dashed #c3c4c7;
            background: #f6f7f7; overflow: hidden; display: flex; align-items: center; justify-content: center;
        }
        .hover-hero-admin .hhs-thumb.is-mobile { aspect-ratio: 3/4; max-width: 200px; }
        .hover-hero-admin .hhs-thumb img,
        .hover-hero-admin .hhs-thumb video { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; background: #111; }
        .hover-hero-admin .hhs-thumb-empty { font-size: 11px; color: #646970; text-align: center; padding: 8px; }
        .hover-hero-admin .hhs-thumb-badge {
            position: absolute; left: 6px; bottom: 6px; z-index: 1;
            background: rgba(0,0,0,.72); color: #fff; font-size: 10px; font-weight: 700;
            letter-spacing: .06em; padding: 3px 6px; border-radius: 3px; pointer-events: none;
        }
        .hover-hero-admin .hhs-media-meta {
            margin-top: 6px; font-size: 11px; color: #646970; word-break: break-all; line-height: 1.35;
        }
        .hover-hero-admin .hhs-slide-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; }
        .hover-hero-admin .hhs-slide-fields .hhs-field.full { grid-column: 1 / -1; }
        .hover-hero-admin .hhs-media-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
        .hover-hero-admin .hhs-media-type {
            display: inline-flex; gap: 4px; background: #eef2f6; border-radius: 6px; padding: 3px;
        }
        .hover-hero-admin .hhs-media-type button {
            border: 0; background: transparent; border-radius: 4px; padding: 5px 10px;
            font-size: 12px; font-weight: 600; color: #646970; cursor: pointer;
        }
        .hover-hero-admin .hhs-media-type button.is-on {
            background: #fff; color: #1d2327; box-shadow: 0 1px 2px rgba(0,0,0,.08);
        }
        .hover-hero-admin .hhs-preview { position: sticky; top: 32px; }
        .hover-hero-admin .hhs-preview-tabs {
            display: inline-flex; gap: 2px; background: #eef2f6; border-radius: 6px; padding: 3px;
        }
        .hover-hero-admin .hhs-preview-tab {
            border: 0; background: transparent; border-radius: 4px; padding: 5px 10px;
            font-size: 12px; font-weight: 600; color: #646970; cursor: pointer;
        }
        .hover-hero-admin .hhs-preview-tab.is-on {
            background: #fff; color: #1d2327; box-shadow: 0 1px 2px rgba(0,0,0,.08);
        }
        .hover-hero-admin .hhs-preview-body {
            padding: 16px; background: #eef2f6; display: flex; flex-direction: column; align-items: center; gap: 10px;
        }
        .hover-hero-admin .hhs-mock-hero {
            position: relative; width: 100%; aspect-ratio: 21/9; border-radius: 6px;
            overflow: hidden; background: #ddd; box-shadow: 0 8px 24px rgba(0,0,0,.12);
        }
        .hover-hero-admin .hhs-mock-hero.is-mobile {
            width: 240px; aspect-ratio: 3/4; border-radius: 18px;
            border: 3px solid #1d2327;
        }
        .hover-hero-admin .hhs-mock-hero img,
        .hover-hero-admin .hhs-mock-hero video,
        .hover-hero-admin .hhs-mock-hero iframe {
            width: 100%; height: 100%; object-fit: cover; object-position: top; border: 0;
        }
        /* 前台影片置中裁切、圖片靠上裁切 */
        .hover-hero-admin .hhs-mock-hero video,
        .hover-hero-admin .hhs-mock-hero iframe { object-position: center; }
        .hover-hero-admin .hhs-preview-ratio {
            margin: 0; font-size: 11px; color: #646970; letter-spacing: .04em;
        }
        .hover-hero-admin .hhs-preview-hint {
            margin: 0; font-size: 11px; line-height: 1.6; color: #8c8f94; text-align: center;
        }
        .hover-hero-admin .hhs-mock-cta {
            position: absolute; left: 50%; bottom: 18%; transform: translateX(-50%);
            color: #fff; font-family: Georgia, serif; font-size: 13px; letter-spacing: .18em;
            text-shadow: 0 1px 8px rgba(0,0,0,.35); white-space: nowrap;
        }
        .hover-hero-admin .hhs-mock-hero.is-mobile .hhs-mock-cta { bottom: 14%; font-size: 11px; }
        .hover-hero-admin .hhs-mock-cta::after {
            content: ""; display: block; width: 72px; height: 1px; background: #fff; margin: 6px auto 0;
        }
        .hover-hero-admin .hhs-preview-foot {
            padding: 10px 16px 14px; display: flex; justify-content: center; gap: 6px;
            border-top: 1px solid #f0f0f1;
        }
        .hover-hero-admin .hhs-dot {
            width: 6px; height: 6px; border-radius: 999px; background: #c3c4c7;
        }
        .hover-hero-admin .hhs-dot.on { width: 18px; background: #2a514d; }
        .hover-hero-admin .hhs-reset-form { margin-top: 8px; }
        .hover-hero-admin .hhs-empty-hint { margin: 0; }
        @media (max-width: 960px) {
            .hover-hero-admin .hhs-layout { grid-template-columns: 1fr; }
            .hover-hero-admin .hhs-preview { position: static; }
            .hover-hero-admin .hhs-grid-2,
            .hover-hero-admin .hhs-media-row,
            .hover-hero-admin .hhs-slide-fields { grid-template-columns: 1fr; }
            .hover-hero-admin .hhs-thumb.is-mobile { max-width: 200px; }
        }
    </style>
    <?php
}

function hhs_admin_footer_script(): void
{
    $screen = function_exists('get_current_screen') ? get_current_screen() : null;
    if (!$screen || $screen->id !== 'toplevel_page_hhs') {
        return;
    }

    $s = hhs_get_settings();
    ?>
    <script>
    jQuery(function($){
        var state = <?php echo wp_json_encode($s, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); ?>;
        var previewIndex = 0;
        var previewMode = 'desktop'; // desktop | mobile

        function esc(s){ return $('<div/>').text(s || '').html(); }

        function slideIndex($el){
            var i = parseInt($el.attr('data-index'), 10);
            return Number.isFinite(i) ? i : 0;
        }

        function ensureSlide(i){
            if (!state.slides[i]) return null;
            if (!state.slides[i].mediaType) state.slides[i].mediaType = 'image';
            if (!state.slides[i].video) state.slides[i].video = { url: '' };
            if (!state.slides[i].image) state.slides[i].image = { url: '', alt: 'HOVER' };
            if (!state.slides[i].imageMobile) state.slides[i].imageMobile = { url: '', alt: 'HOVER' };
            if (typeof state.slides[i].image.url !== 'string') state.slides[i].image.url = '';
            if (typeof state.slides[i].image.alt !== 'string') state.slides[i].image.alt = 'HOVER';
            if (typeof state.slides[i].imageMobile.url !== 'string') state.slides[i].imageMobile.url = '';
            if (typeof state.slides[i].imageMobile.alt !== 'string') {
                state.slides[i].imageMobile.alt = state.slides[i].image.alt || 'HOVER';
            }
            if (typeof state.slides[i].video.url !== 'string') state.slides[i].video.url = '';
            return state.slides[i];
        }

        (state.slides || []).forEach(function(_, i){ ensureSlide(i); });

        function fileLabel(url){
            if (!url) return '';
            try {
                var path = String(url).split('?')[0];
                var name = path.substring(path.lastIndexOf('/') + 1);
                return decodeURIComponent(name || url);
            } catch (e) {
                return url;
            }
        }

        var VIDEO_MAX_BYTES = <?php echo (int) HHS_VIDEO_MAX_BYTES; ?>;
        var VIDEO_MAX_MB = Math.round(VIDEO_MAX_BYTES / 1048576);
        var VIDEO_EXT_RE = /\.(mp4|m4v|mov|webm|ogv|ogg|avi|mpeg|mpg|3gp|3g2)(?:$|\?)/i;

        function youtubeId(url){
            if (!url) return '';
            var raw = String(url).trim();
            // 舊資料相容：仍辨識 YouTube，方便提示改上傳
            if (/^[\w-]{11}$/.test(raw)) return raw;
            var m = raw.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^"'<\s]*?[?&])?v=|embed\/|shorts\/|live\/|v\/)|[?&]v=)([\w-]{11})/);
            if (m) return m[1];
            m = raw.match(/youtube(?:-nocookie)?\.com\/watch\?v=([\w-]{11})/);
            return m ? m[1] : '';
        }

        function youtubeThumb(id){
            return id ? 'https://i.ytimg.com/vi/'+id+'/maxresdefault.jpg' : '';
        }

        function youtubeEmbedSrc(id){
            if (!id) return '';
            return 'https://www.youtube.com/embed/'+id
                + '?autoplay=1&mute=1&controls=0&playsinline=1&rel=0&modestbranding=1'
                + '&loop=1&playlist='+id+'&start=5&enablejsapi=1&iv_load_policy=3&disablekb=1&fs=0';
        }

        function mediaUrl(att){
            if (!att) return '';
            return att.url || att.link || (att.sizes && att.sizes.full && att.sizes.full.url) || '';
        }

        function attachmentBytes(att){
            if (!att) return 0;
            var n = Number(att.filesizeInBytes || att.filesize || 0);
            return Number.isFinite(n) ? n : 0;
        }

        function isAllowedVideoAttachment(att){
            if (!att) return false;
            var mime = String(att.mime || '').toLowerCase();
            if (mime.indexOf('video/') === 0) return true;
            var name = String(att.filename || att.name || mediaUrl(att) || '');
            return VIDEO_EXT_RE.test(name);
        }

        function isImageAttachment(att){
            if (!att) return false;
            var mime = String(att.mime || '').toLowerCase();
            if (mime.indexOf('image/') === 0) return true;
            var name = String(att.filename || att.name || mediaUrl(att) || '');
            if (VIDEO_EXT_RE.test(name)) return false;
            return /\.(jpe?g|png|gif|webp|avif|bmp)(?:$|\?)/i.test(name);
        }

        function isYoutubeThumbUrl(url){
            return /ytimg\.com|hqdefault|maxresdefault|mqdefault|sddefault/i.test(String(url || ''));
        }

        function validateVideoAttachment(att){
            if (!isAllowedVideoAttachment(att)) {
                return '請選擇影片檔（MP4、WebM、MOV、M4V、OGV、MPEG、3GP 等）。';
            }
            var bytes = attachmentBytes(att);
            if (bytes > VIDEO_MAX_BYTES) {
                return '影片超過 '+VIDEO_MAX_MB+'MB 上限（目前約 '+(bytes/1048576).toFixed(1)+'MB）。系統不會轉碼降畫質，請改用較小的原始檔再上傳。';
            }
            return '';
        }

        /** 一律用原始檔網址（不走縮圖／CDN 改寫） */
        function originalVideoUrl(att){
            if (!att) return '';
            return att.url || mediaUrl(att) || '';
        }

        function attachmentPosterUrl(att){
            if (!att) return '';
            var poster = (att.image && (att.image.src || att.image.url))
                || (att.thumb && (att.thumb.src || att.thumb.url))
                || '';
            if (!poster) return '';
            if (poster.indexOf('/images/media/video') !== -1) return '';
            if (isYoutubeThumbUrl(poster)) return '';
            return poster;
        }

        function newSlide(){
            return {
                id: 'slide-' + Date.now(),
                enabled: true,
                mediaType: 'image',
                image: { url: '', alt: 'HOVER' },
                imageMobile: { url: '', alt: 'HOVER' },
                video: { url: '' },
                link: { href: '/products' },
                cta: { label: 'SHOP NOW', show: true }
            };
        }

        function slideHasMedia(s){
            if (!s) return false;
            if (s.mediaType === 'video') return !!(s.video && s.video.url);
            return !!(s.image && s.image.url);
        }

        function activeSlides(){
            if (!state.enabled) return [];
            return (state.slides || []).filter(function(s){
                return s.enabled && slideHasMedia(s);
            });
        }

        function resolveMobileImage(slide){
            if (slide.imageMobile && slide.imageMobile.url) return slide.imageMobile.url;
            return slide.image && slide.image.url ? slide.image.url : '';
        }

        function cropConfig(target){
            // 對齊前台主圖實際顯示比例（見檔案開頭說明）
            if (target === 'mobile') {
                return { ratio: 3/4, label: '3:4', w: 1200, h: 1600, maxW: 1200 };
            }
            return { ratio: 21/9, label: '21:9', w: 2520, h: 1080, maxW: 2520 };
        }

        function openCropFrame(index, target){
            if (typeof wp === 'undefined' || !wp.media) {
                alert('媒體庫尚未載入，請重新整理頁面後再試。');
                return;
            }
            var cfg = cropConfig(target);
            var ratio = cfg.ratio;

            function imgSelectOptions(attachment, controller){
                var w = attachment.get('width');
                var h = attachment.get('height');
                var selW = w;
                var selH = Math.round(w / ratio);
                if (selH > h) {
                    selH = h;
                    selW = Math.round(h * ratio);
                }
                var x1 = Math.round((w - selW) / 2);
                var y1 = Math.round((h - selH) / 2);
                controller.set('canSkipCrop', false);
                return {
                    handles: true, keys: true, instance: true, persistent: true,
                    imageWidth: w, imageHeight: h,
                    aspectRatio: cfg.label,
                    minWidth: Math.min(120, selW),
                    minHeight: Math.min(120, selH),
                    x1: x1, y1: y1, x2: x1 + selW, y2: y1 + selH
                };
            }

            var HhsCropper = wp.media.controller.Cropper.extend({
                doCrop: function(attachment){
                    var cd = attachment.get('cropDetails');
                    var cropW = cd.width || (cd.x2 - cd.x1);
                    var dstW = Math.min(cfg.maxW, cropW);
                    cd.dst_width = dstW;
                    cd.dst_height = Math.round(dstW / ratio);
                    return wp.ajax.post('crop-image', {
                        nonce: attachment.get('nonces').edit,
                        id: attachment.get('id'),
                        context: 'hover-hero',
                        cropDetails: cd
                    });
                }
            });

            var frame = wp.media({
                button: { text: '下一步：裁切 ' + cfg.label, close: false },
                states: [
                    new wp.media.controller.Library({
                        title: '選擇' + (target === 'mobile' ? '手機' : '桌機') + '圖片（強制裁切 ' + cfg.label + '｜勿選影片）',
                        library: wp.media.query({ type: 'image' }),
                        multiple: false,
                        date: false,
                        suggestedWidth: cfg.w,
                        suggestedHeight: cfg.h
                    }),
                    new HhsCropper({ imgSelectOptions: imgSelectOptions })
                ]
            });

            frame.on('select', function(){
                var selection = frame.state().get('selection');
                var model = selection && selection.first ? selection.first() : null;
                var att = model && model.toJSON ? model.toJSON() : null;
                // 影片不能走 WP crop-image；誤選會出現「裁剪圖片時發生錯誤」
                if (!isImageAttachment(att) || isAllowedVideoAttachment(att)) {
                    alert('裁切只支援圖片（JPG／PNG／WebP 等），請勿選擇影片檔。\n影片請用「上傳／選擇影片」。');
                    return;
                }
                if (!att.width || !att.height) {
                    alert('無法讀取圖片尺寸，請改選其他圖片後再裁切。');
                    return;
                }
                frame.setState('cropper');
            });
            frame.on('cropped', function(cropped){
                var slide = ensureSlide(index);
                if (slide && cropped && cropped.url) {
                    if (target === 'mobile') {
                        slide.imageMobile.url = cropped.url;
                        if (!slide.imageMobile.alt) slide.imageMobile.alt = slide.image.alt || 'HOVER';
                        // 影片模式下手機圖只當靜態海報，不可把 slide 改成圖片
                    } else if (slide.mediaType === 'video') {
                        // 影片桌機側若裁切到圖，只更新海報
                        slide.image.url = cropped.url;
                    } else {
                        slide.mediaType = 'image';
                        slide.image.url = cropped.url;
                    }
                    renderSlides();
                }
                frame.close();
            });
            frame.on('skippedcrop', function(){
                alert('請完成裁切後再使用。');
            });
            frame.open();
        }

        function desktopThumbHtml(slide){
            var isVideo = slide.mediaType === 'video';
            var poster = slide.image && slide.image.url ? slide.image.url : '';
            var videoUrl = slide.video && slide.video.url ? slide.video.url : '';
            var yt = youtubeId(videoUrl);
            var html = '';

            if (isVideo) {
                // 上傳影片：縮圖直接播影片幀，避免舊海報／YouTube 封面蓋住新片
                if (videoUrl && !yt) {
                    var safePoster = poster && !isYoutubeThumbUrl(poster) ? poster : '';
                    html = '<video key="'+esc(videoUrl)+'" src="'+esc(videoUrl)+'#t=0.1" muted playsinline preload="metadata"'+(safePoster ? ' poster="'+esc(safePoster)+'"' : '')+'></video>';
                } else if (yt) {
                    html = '<img src="'+esc(poster && isYoutubeThumbUrl(poster) ? poster : youtubeThumb(yt))+'" alt="">';
                } else if (poster && !isYoutubeThumbUrl(poster)) {
                    html = '<img src="'+esc(poster)+'" alt="">';
                } else {
                    return '<div class="hhs-thumb-empty">尚未上傳影片</div>';
                }
                html += '<span class="hhs-thumb-badge">'+(yt ? 'YT' : 'VIDEO')+'</span>';
                return html;
            }

            if (poster) {
                return '<img src="'+esc(poster)+'" alt=""><span class="hhs-thumb-badge">21:9</span>';
            }
            return '<div class="hhs-thumb-empty">尚未選桌機圖</div>';
        }

        function mobileThumbHtml(slide){
            var url = resolveMobileImage(slide);
            if (url) {
                var badge = (slide.imageMobile && slide.imageMobile.url) ? '3:4' : '沿用桌機';
                return '<img src="'+esc(url)+'" alt=""><span class="hhs-thumb-badge">'+badge+'</span>';
            }
            return '<div class="hhs-thumb-empty">尚未選手機圖<br><span style="opacity:.75">可留空沿用桌機</span></div>';
        }

        function renderSlides(){
            var $list = $('#hhs-slides-list').empty();
            if (!state.slides || !state.slides.length) {
                state.slides = [newSlide()];
            }

            state.slides.forEach(function(slide, i){
                ensureSlide(i);
                slide = state.slides[i];
                var isVideo = slide.mediaType === 'video';
                var yt = isVideo ? youtubeId(slide.video && slide.video.url) : '';
                var desktopMeta = '';
                var mobileMeta = '';
                if (isVideo && slide.video.url) {
                    desktopMeta = yt
                        ? '<div class="hhs-media-meta">YouTube：'+esc(yt)+'</div>'
                        : '<div class="hhs-media-meta">影片：'+esc(fileLabel(slide.video.url))+'</div>';
                    if (slide.image.url) desktopMeta += '<div class="hhs-media-meta">海報：'+esc(fileLabel(slide.image.url))+'</div>';
                } else if (!isVideo && slide.image.url) {
                    desktopMeta = '<div class="hhs-media-meta">'+esc(fileLabel(slide.image.url))+'</div>';
                }
                if (slide.imageMobile && slide.imageMobile.url) {
                    mobileMeta = '<div class="hhs-media-meta">'+esc(fileLabel(slide.imageMobile.url))+'</div>';
                } else if (slide.image && slide.image.url) {
                    mobileMeta = '<div class="hhs-media-meta">目前沿用桌機圖</div>';
                }

                var html = '<div class="hhs-slide" data-index="'+i+'">';
                html += '<div class="hhs-slide-head">';
                html += '<span class="hhs-slide-title">Slide '+(i+1)+' · '+(isVideo ? (yt ? 'YouTube' : '影片') : '圖片')+'</span>';
                html += '<div class="hhs-slide-actions">';
                html += '<button type="button" class="button button-small hhs-move" data-dir="-1"'+(i===0?' disabled':'')+'>↑</button>';
                html += '<button type="button" class="button button-small hhs-move" data-dir="1"'+(i===state.slides.length-1?' disabled':'')+'>↓</button>';
                html += '<button type="button" class="button button-small hhs-remove"'+(state.slides.length<=1?' disabled':'')+'>刪除</button>';
                html += '</div></div>';
                html += '<div class="hhs-slide-body">';
                html += '<div class="hhs-media-row">';
                html += '<div class="hhs-media-col">';
                html += '<span class="hhs-media-col-label">桌機主圖 <span>裁切 21:9</span></span>';
                html += '<div class="hhs-thumb" data-thumb="'+i+'">'+desktopThumbHtml(slide)+'</div>';
                html += desktopMeta;
                html += '<div class="hhs-media-actions">';
                if (isVideo) {
                    html += '<button type="button" class="button button-primary button-small hhs-pick-video" data-index="'+i+'">上傳／選擇影片</button>';
                    html += '<button type="button" class="button button-small hhs-pick-poster" data-index="'+i+'">海報圖（選填）</button>';
                } else {
                    html += '<button type="button" class="button button-primary button-small hhs-pick-crop" data-index="'+i+'" data-target="desktop">選圖並裁切</button>';
                }
                html += '<button type="button" class="button button-small hhs-clear-desktop" data-index="'+i+'">清除</button>';
                html += '</div></div>';
                html += '<div class="hhs-media-col">';
                html += '<span class="hhs-media-col-label">'+(isVideo ? '手機海報圖' : '手機主圖')+' <span>裁切 3:4</span></span>';
                html += '<div class="hhs-thumb is-mobile" data-thumb-mobile="'+i+'">'+mobileThumbHtml(slide)+'</div>';
                html += mobileMeta;
                html += '<div class="hhs-media-actions">';
                html += '<button type="button" class="button button-primary button-small hhs-pick-crop" data-index="'+i+'" data-target="mobile">'+(isVideo ? '選海報並裁切' : '選圖並裁切')+'</button>';
                html += '<button type="button" class="button button-small hhs-clear-mobile" data-index="'+i+'">清除</button>';
                html += '</div></div>';
                html += '</div>';
                html += '<div class="hhs-slide-fields">';
                html += '<label class="hhs-switch hhs-span-2"><input type="checkbox" class="hhs-enabled" data-index="'+i+'"'+(slide.enabled?' checked':'')+'>';
                html += '<span class="hhs-switch-ui"></span><span class="hhs-switch-label">啟用此張</span></label>';
                html += '<div class="hhs-field full"><label class="hhs-label">呈現方式</label>';
                html += '<div class="hhs-media-type">';
                html += '<button type="button" class="hhs-set-type'+(isVideo?'':' is-on')+'" data-index="'+i+'" data-type="image">圖片</button>';
                html += '<button type="button" class="hhs-set-type'+(isVideo?' is-on':'')+'" data-index="'+i+'" data-type="video">影片</button>';
                html += '</div>';
                html += '<p class="description" style="margin:6px 0 0">'+(isVideo
                    ? ('請用「上傳／選擇影片」選檔，上限 '+VIDEO_MAX_MB+'MB。系統保留原始畫質、不做轉碼。支援 MP4、WebM、MOV、M4V、OGV、MPEG、3GP；建議 H.264 MP4。')
                    : '桌機建議寬 2520 以上（21:9）；手機建議 1200×1600（3:4）。人物主體（含腳）請離上下邊緣留一點空間，可於右側切換預覽確認。')+'</p></div>';
                if (isVideo && yt) {
                    html += '<div class="notice notice-warning inline" style="margin:0 0 12px"><p style="margin:0">此張仍是舊的 YouTube 連結。請改上傳影片檔後儲存，前台才會改為自架影片。</p></div>';
                }
                html += '<div class="hhs-field full"><label class="hhs-label">'+(isVideo ? '影片／海報替代文字' : '圖片替代文字')+'</label>';
                html += '<input type="text" class="regular-text hhs-alt" data-index="'+i+'" value="'+esc(slide.image.alt)+'"></div>';
                html += '<div class="hhs-field full"><label class="hhs-label">點擊連結</label>';
                html += '<input type="text" class="regular-text hhs-href" data-index="'+i+'" value="'+esc(slide.link.href)+'" placeholder="/products"></div>';
                html += '<label class="hhs-switch"><input type="checkbox" class="hhs-cta-show" data-index="'+i+'"'+(slide.cta.show?' checked':'')+'>';
                html += '<span class="hhs-switch-ui"></span><span class="hhs-switch-label">顯示 CTA</span></label>';
                html += '<div class="hhs-field"><label class="hhs-label">CTA 文字</label>';
                html += '<input type="text" class="regular-text hhs-cta-label" data-index="'+i+'" value="'+esc(slide.cta.label)+'"></div>';
                html += '</div></div></div>';

                $list.append(html);
            });

            renderPreview();
        }

        function renderPreview(){
            $('[data-field]').each(function(){
                var el = $(this);
                var path = el.data('field').split('.');
                var val = el.is(':checkbox') ? el.is(':checked') : el.val();
                if (path.length === 1) state[path[0]] = val;
            });

            var $preview = $('#hhs-live-preview');
            $preview.toggleClass('is-desktop', previewMode === 'desktop');
            $preview.toggleClass('is-mobile', previewMode === 'mobile');
            $preview.attr('data-mode', previewMode);
            $('#hhs-preview-ratio').text(
                previewMode === 'mobile'
                    ? '手機預覽 · 3:4（對齊前台手機主圖）'
                    : '桌機預覽 · 21:9（對齊前台桌機主圖）'
            );
            $('#hhs-preview-hint').text(
                previewMode === 'mobile'
                    ? '前台高度約為手機螢幕的 78%，不同手機會左右多裁一些。'
                    : '前台高度＝螢幕高度扣掉選單，寬螢幕會從下緣多裁一些；舊的 16:9 圖片下方會被裁掉，建議重新裁切。'
            );

            var slides = activeSlides();
            if (!slides.length) {
                $preview.html('<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#646970;font-size:12px;padding:12px;text-align:center">尚無啟用中的主圖／影片</div>');
                $('#hhs-preview-dots').empty();
                return;
            }

            if (previewIndex >= slides.length) previewIndex = 0;
            var slide = slides[previewIndex];
            var html = '';
            if (slide.mediaType === 'video' && slide.video && slide.video.url) {
                var ytPreview = youtubeId(slide.video.url);
                if (ytPreview) {
                    html = '<iframe src="'+esc(youtubeEmbedSrc(ytPreview))+'" title="YouTube preview" allow="autoplay; encrypted-media" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none"></iframe>';
                } else {
                    var posterRaw = previewMode === 'mobile'
                        ? (resolveMobileImage(slide) || (slide.image && slide.image.url) || '')
                        : ((slide.image && slide.image.url) || '');
                    var poster = posterRaw && !isYoutubeThumbUrl(posterRaw) ? posterRaw : '';
                    // cache-bust：更換影片後強制重載，避免仍顯示上一支畫面
                    var videoSrc = slide.video.url + (slide.video.url.indexOf('?') >= 0 ? '&' : '?') + 'hhs=' + encodeURIComponent(String(slide.video.url).slice(-24));
                    html = '<video key="'+esc(slide.video.url)+'" src="'+esc(videoSrc)+'"'+(poster ? ' poster="'+esc(poster)+'"' : '')+' muted autoplay loop playsinline preload="auto"></video>';
                }
            } else {
                var imgUrl = previewMode === 'mobile' ? resolveMobileImage(slide) : (slide.image && slide.image.url);
                var imgAlt = previewMode === 'mobile' && slide.imageMobile && slide.imageMobile.alt
                    ? slide.imageMobile.alt
                    : (slide.image && slide.image.alt) || '';
                html = imgUrl
                    ? '<img src="'+esc(imgUrl)+'" alt="'+esc(imgAlt)+'">'
                    : '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#646970;font-size:12px">尚未設定圖片</div>';
            }
            if (slide.cta && slide.cta.show && slide.cta.label) {
                html += '<div class="hhs-mock-cta">'+esc(slide.cta.label)+'</div>';
            }
            $preview.html(html);

            var dots = '';
            slides.forEach(function(_, i){
                dots += '<span class="hhs-dot'+(i===previewIndex?' on':'')+'"></span>';
            });
            $('#hhs-preview-dots').html(dots);
        }

        $(document).on('click', '#hhs-add-slide', function(){
            state.slides.push(newSlide());
            renderSlides();
        });

        $(document).on('click', '.hhs-remove', function(){
            var i = slideIndex($(this).closest('.hhs-slide'));
            if (state.slides.length <= 1) return;
            state.slides.splice(i, 1);
            renderSlides();
        });

        $(document).on('click', '.hhs-move', function(){
            var i = slideIndex($(this).closest('.hhs-slide'));
            var dir = parseInt($(this).attr('data-dir'), 10);
            var j = i + dir;
            if (j < 0 || j >= state.slides.length) return;
            var tmp = state.slides[i];
            state.slides[i] = state.slides[j];
            state.slides[j] = tmp;
            renderSlides();
        });

        $(document).on('click', '.hhs-set-type', function(){
            var i = slideIndex($(this));
            var type = $(this).attr('data-type');
            var slide = ensureSlide(i);
            if (!slide) return;
            slide.mediaType = type === 'video' ? 'video' : 'image';
            renderSlides();
        });

        $(document).on('click', '.hhs-pick-crop', function(){
            openCropFrame(slideIndex($(this)), $(this).attr('data-target') === 'mobile' ? 'mobile' : 'desktop');
        });

        $(document).on('click', '.hhs-preview-tab', function(){
            previewMode = $(this).attr('data-preview-mode') === 'mobile' ? 'mobile' : 'desktop';
            $('.hhs-preview-tab').removeClass('is-on');
            $(this).addClass('is-on');
            renderPreview();
        });

        $(document).on('click', '.hhs-pick-video', function(){
            if (typeof wp === 'undefined' || !wp.media) {
                alert('媒體庫尚未載入，請重新整理頁面後再試。');
                return;
            }
            var i = slideIndex($(this));
            var frame = wp.media({
                title: '上傳／選擇主視覺影片（上限 '+VIDEO_MAX_MB+'MB）',
                button: { text: '使用這支影片' },
                multiple: false,
                library: { type: 'video' }
            });
            frame.on('select', function(){
                var att = frame.state().get('selection').first().toJSON();
                var err = validateVideoAttachment(att);
                if (err) {
                    alert(err);
                    return;
                }
                var url = originalVideoUrl(att);
                var slide = ensureSlide(i);
                if (!slide || !url) {
                    alert('無法取得影片網址，請確認檔案已上傳完成後再選一次。');
                    return;
                }
                slide.mediaType = 'video';
                // 存原始上傳檔 URL；更換時清掉舊海報／YouTube 封面，避免仍顯示舊畫面
                slide.video.url = url;
                slide.image.url = attachmentPosterUrl(att);
                // 舊 YouTube 手機封面一併清掉，避免手機預覽還是舊圖
                if (slide.imageMobile && isYoutubeThumbUrl(slide.imageMobile.url)) {
                    slide.imageMobile.url = '';
                }
                // 即時預覽對準剛更換的這張（activeSlides 索引）
                var actives = activeSlides();
                var previewAt = actives.findIndex(function(s){ return s === slide; });
                if (previewAt < 0) previewAt = actives.findIndex(function(s){ return s && s.id === slide.id; });
                previewIndex = previewAt >= 0 ? previewAt : 0;
                renderSlides();
            });
            frame.open();
        });

        $(document).on('click', '.hhs-pick-poster', function(){
            if (typeof wp === 'undefined' || !wp.media) {
                alert('媒體庫尚未載入，請重新整理頁面後再試。');
                return;
            }
            var i = slideIndex($(this));
            var frame = wp.media({ title: '選擇影片海報圖（僅圖片）', button: { text: '使用這張圖' }, multiple: false, library: { type: 'image' } });
            frame.on('select', function(){
                var att = frame.state().get('selection').first().toJSON();
                if (!isImageAttachment(att) || isAllowedVideoAttachment(att)) {
                    alert('海報只支援圖片，請勿選擇影片檔。');
                    return;
                }
                var url = mediaUrl(att);
                var slide = ensureSlide(i);
                if (!slide || !url) {
                    alert('無法取得圖片網址，請改選其他檔案。');
                    return;
                }
                slide.mediaType = 'video';
                slide.image.url = url;
                renderSlides();
            });
            frame.open();
        });

        $(document).on('click', '.hhs-clear-desktop', function(){
            var slide = ensureSlide(slideIndex($(this)));
            if (!slide) return;
            slide.image.url = '';
            slide.video.url = '';
            renderSlides();
        });

        $(document).on('click', '.hhs-clear-mobile', function(){
            var slide = ensureSlide(slideIndex($(this)));
            if (!slide) return;
            slide.imageMobile.url = '';
            renderSlides();
        });

        $(document).on('input change', '.hhs-alt', function(){
            var slide = ensureSlide(slideIndex($(this)));
            if (!slide) return;
            slide.image.alt = $(this).val();
            if (slide.imageMobile) slide.imageMobile.alt = $(this).val();
            renderPreview();
        });
        $(document).on('input change', '.hhs-href', function(){
            var slide = ensureSlide(slideIndex($(this)));
            if (slide) slide.link.href = $(this).val();
        });
        $(document).on('input change', '.hhs-cta-label', function(){
            var slide = ensureSlide(slideIndex($(this)));
            if (slide) slide.cta.label = $(this).val();
            renderPreview();
        });
        $(document).on('change', '.hhs-enabled', function(){
            var slide = ensureSlide(slideIndex($(this)));
            if (slide) slide.enabled = $(this).is(':checked');
            renderPreview();
        });
        $(document).on('change', '.hhs-cta-show', function(){
            var slide = ensureSlide(slideIndex($(this)));
            if (slide) slide.cta.show = $(this).is(':checked');
            renderPreview();
        });
        $(document).on('input change', '[data-field]', renderPreview);

        $('#hhs-live-preview').on('click', function(){
            var slides = activeSlides();
            if (slides.length <= 1) return;
            previewIndex = (previewIndex + 1) % slides.length;
            renderPreview();
        });

        $('#hhs-form').on('submit', function(){
            $('[data-field]').each(function(){
                var el = $(this);
                var path = el.data('field').split('.');
                var val = el.is(':checkbox') ? el.is(':checked') : el.val();
                if (path.length === 1) state[path[0]] = val;
            });
            state.autoplayMs = Math.max(2000, Math.min(15000, parseInt(state.autoplayMs, 10) || 5000));
            $('#hhs-payload').val(JSON.stringify(state));
        });

        renderSlides();
    });
    </script>
    <?php
}
