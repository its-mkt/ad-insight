import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

/**
 * 릴리즈 표기: 배포(=main 반영) 날짜 기준 YY.MM.DD, 같은 날 두 번째부터 -2, -3 …
 * main 의 first-parent 커밋 하나가 배포(push) 하나에 해당하므로, HEAD 와 같은 날(KST)인 커밋 수가 그날의 배포 순번이다.
 * git 을 못 읽으면(압축본 등) 빌드 날짜만 쓴다.
 */
function releaseInfo(): { tag: string; commit: string } {
  const kstDay = (sec: number) => new Date(sec * 1000 + 9 * 3600 * 1000).toISOString().slice(2, 10).replace(/-/g, '.');
  try {
    const git = (cmd: string) => execSync(`git ${cmd}`, { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const [sha, headSec] = git('log -1 --format=%h%x20%ct').split(' ');
    const day = kstDay(Number(headSec));
    const n = git('log --first-parent --format=%ct HEAD')
      .split('\n')
      .filter((s) => kstDay(Number(s)) === day).length;
    return { tag: `v${day}${n > 1 ? `-${n}` : ''}`, commit: sha };
  } catch {
    return { tag: `v${kstDay(Date.now() / 1000)}`, commit: '' };
  }
}
const release = releaseInfo();

/**
 * 마우스 기기에서만 호버 — `:hover` 가 든 규칙을 모두 `@media (hover: hover) and (pointer: fine)` 안으로 옮긴다.
 * 휴대폰·태블릿은 누르면 :hover 가 걸린 채 남아(눌렀던 버튼 바탕이 그대로 남는 등) 호버 효과를 끈다.
 * 트랙패드·마우스를 연결한 태블릿은 조건을 만족해 호버가 보인다. 스타일 파일마다 감싸지 않고 여기서 한 번에 처리한다.
 * `a:hover, a:focus-visible` 처럼 섞인 선택자는 :hover 쪽만 떼어 옮긴다.
 */
const HOVER_MEDIA = '(hover: hover) and (pointer: fine)';
const HOVER_RE = /:hover\b/;
// postcss 를 직접 의존성으로 두지 않아 타입은 쓰는 만큼만 적는다
type CssNode = { type: string; name?: string; params?: string; parent?: CssNode };
type CssRule = CssNode & {
  selector: string;
  selectors: string[];
  clone(over: { selectors: string[] }): CssRule;
  before(node: unknown): void;
  replaceWith(node: unknown): void;
  remove(): void;
};
const hoverOnlyOnPointerDevices = {
  postcssPlugin: 'hover-only-on-pointer-devices',
  Rule(rule: CssRule, { AtRule }: { AtRule: new (o: { name: string; params: string }) => { append(n: unknown): void } }) {
    if (!HOVER_RE.test(rule.selector)) return;
    for (let p = rule.parent; p; p = p.parent) {
      if (p.type === 'atrule' && p.name === 'media' && p.params === HOVER_MEDIA) return;
    }
    const hover = rule.selectors.filter((s) => HOVER_RE.test(s));
    const rest = rule.selectors.filter((s) => !HOVER_RE.test(s));
    const media = new AtRule({ name: 'media', params: HOVER_MEDIA });
    media.append(rule.clone({ selectors: hover }));
    if (rest.length === 0) {
      rule.replaceWith(media);
    } else {
      rule.selectors = rest;
      rule.before(media);
    }
  },
};

/** 로컬 데이터 파일 요청 — 배포 경로(/ad-insight/)가 붙은 주소와 붙지 않은 주소 모두 */
const LOCAL_DATA_URL = /^(\/ad-insight)?\/data\/latest\.json/;

/**
 * 앱 경로 — 기본은 its.itket.com/ad-insight/ (GitHub Pages).
 * cafe24(itketweb.cafe24.com/its/ad-insight/)용 빌드는 APP_BASE=/its/ad-insight/ 로 만들고, 그때는 .htaccess 도 함께 만든다
 */
const APP_BASE = process.env.APP_BASE || '/ad-insight/';

/** Apache(cafe24)용 .htaccess — /its/ad-insight/itket/quotes 처럼 파일이 없는 주소는 index.html 로 열고, index.html 은 캐시하지 않는다 */
const htaccessOf = (base: string) => `# vite build 가 만든다 (vite.config.ts)
DirectoryIndex index.html
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase ${base}
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . ${base}index.html [L]
</IfModule>
ErrorDocument 404 ${base}index.html
<IfModule mod_headers.c>
  <FilesMatch "^index\\.html$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
`;

/**
 * cafe24 빌드는 앱 로그인(Supabase) 대신 그룹웨어 로그인으로 연다 (2026-12-02 사용자 결정).
 * 화면은 같은 서버의 gw-auth.php 에서 그룹웨어 세션으로 서명된 열람 토큰을 받고, 데이터 웹앱이 그 서명을 확인한다
 */
const GW_AUTH = APP_BASE.startsWith('/its/');

/**
 * 그룹웨어 세션 확인 PHP — 그룹웨어 로그인(/its2/lib/login.php)이 서버 세션에 남기는 ITS_USERID, 세션이 끝났으면 로그인 기록(같은 IP·24시간)을 보고(쿠키만으로는 믿지 않는다),
 * 로그인했으면 12시간짜리 열람 토큰(gw.아이디.만료.서명)을 준다. 서명 비밀값은 웹 폴더 밖 ad-insight-gw-secret.php 에 둔다 (저장소에 넣지 않음).
 * ?verify=토큰 은 수집기 웹앱이 토큰이 진짜인지 묻는 곳 — 비밀값을 웹앱에 나눠 두지 않으려고 서명 확인은 여기서만 한다.
 * 그룹웨어 서버가 옛 PHP(5.x)라 http_response_code·?? 같은 새 문법을 쓰지 않는다
 */
const GW_AUTH_PHP = `<?php
// vite build 가 만든다 (vite.config.ts) — 그룹웨어 로그인 확인 후 광고 인사이트 열람 토큰 발급
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function gwSecret() {
  $f = dirname($_SERVER['DOCUMENT_ROOT']) . '/ad-insight-gw-secret.php';
  $s = file_exists($f) ? include $f : '';
  return (is_string($s) && strlen($s) >= 32) ? $s : '';
}
// 수집기 웹앱의 토큰 확인 — {"ok":true,"id":"…"} 또는 {"ok":false}
if (isset($_GET['verify'])) {
  $t = (string) $_GET['verify'];
  $secret = gwSecret();
  $ok = false;
  if ($secret !== '' && preg_match('/^gw\\.([a-z0-9_]{2,30})\\.(\\d{9,11})\\.([0-9a-f]{64})$/', $t, $m) && (int) $m[2] > time()) {
    $ok = hash_hmac('sha256', $m[1] . '.' . $m[2], $secret) === $m[3];
  }
  echo $ok ? json_encode(array('ok' => true, 'id' => $m[1], 'exp' => (int) $m[2])) : '{"ok":false}';
  exit;
}
session_start();
$cookieId = isset($_COOKIE['ITS_ID']) ? (string) $_COOKIE['ITS_ID'] : '';
$id = isset($_SESSION['ITS_USERID']) ? (string) $_SESSION['ITS_USERID'] : '';
if ($id !== '' && strtolower($cookieId) !== strtolower($id)) $id = '';
// (임시) ?diag=1 — 어느 확인이 실패하는지 예/아니오만 돌려준다 (값·아이디는 내보내지 않음)
$diag = array('session' => $id !== '', 'cookie' => $cookieId !== '', 'cookieOk' => (bool) preg_match('/^[A-Za-z0-9_]{2,30}$/', $cookieId));
// 서버 세션은 약 24분이면 사라지고 그룹웨어 쿠키는 하루 간다 — 세션이 없으면 그룹웨어 로그인 기록(ITSlogin_log)으로 확인한다:
// 쿠키의 아이디가 최근 24시간 안에 지금 접속한 IP 에서 로그인했고 퇴사(retired=Y)가 아니면 통과 (쿠키만 위조해서는 바깥에서 못 들어온다)
if (($id === '' || isset($_GET['diag'])) && preg_match('/^[A-Za-z0-9_]{2,30}$/', $cookieId)) {
  include $_SERVER['DOCUMENT_ROOT'] . '/config/db_info.php';
  include $_SERVER['DOCUMENT_ROOT'] . '/config/db_connect.php';
  $diag['db'] = isset($DB_CONNECT) && $DB_CONNECT ? true : false;
  if (isset($DB_CONNECT) && $DB_CONNECT) {
    if (!empty($_SERVER['HTTP_CLIENT_IP'])) $ip = $_SERVER['HTTP_CLIENT_IP'];
    elseif (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) { $ips = explode(',', $_SERVER['HTTP_X_FORWARDED_FOR']); $ip = trim($ips[0]); }
    else $ip = $_SERVER['REMOTE_ADDR'];
    $sid = mysql_real_escape_string($cookieId, $DB_CONNECT);
    $sip = mysql_real_escape_string($ip, $DB_CONNECT);
    $since = date('Y-m-d H:i:s', time() - 86400);
    $r1 = mysql_query("SELECT ID FROM ITSlogin_log WHERE ID = '{$sid}' AND action = 'IN' AND ip = '{$sip}' AND wdate >= '{$since}' LIMIT 1", $DB_CONNECT);
    $r2 = mysql_query("SELECT UID FROM ITSmember_tb WHERE ID = '{$sid}' AND retired = 'Y' LIMIT 1", $DB_CONNECT);
    $r3 = mysql_query("SELECT ID FROM ITSlogin_log WHERE ID = '{$sid}' AND action = 'IN' AND wdate >= '{$since}' LIMIT 1", $DB_CONNECT);
    $hit = $r1 && mysql_fetch_array($r1);
    $ret = $r2 && mysql_fetch_array($r2);
    $diag['logAny24h'] = (bool) ($r3 && mysql_fetch_array($r3));
    $diag['logSameIp'] = (bool) $hit;
    $diag['retired'] = (bool) $ret;
    $diag['queryOk'] = (bool) $r1;
    if ($hit && !$ret && $id === '') $id = $cookieId;
  }
}
if (isset($_GET['diag'])) { echo json_encode($diag); exit; }
if ($id === '' || !preg_match('/^[A-Za-z0-9_]{2,30}$/', $id)) {
  header('HTTP/1.1 401 Unauthorized');
  echo '{"error":"login_required","login":"/its2/login.php"}';
  exit;
}
$secret = gwSecret();
if ($secret === '') {
  header('HTTP/1.1 500 Internal Server Error');
  echo '{"error":"not_configured"}';
  exit;
}
$id = strtolower($id);
$exp = time() + 12 * 3600;
$sig = hash_hmac('sha256', $id . '.' . $exp, $secret);
$name = isset($_SESSION['ITS_USERNAME']) ? (string) $_SESSION['ITS_USERNAME'] : (isset($_COOKIE['ITS_NAME']) ? (string) $_COOKIE['ITS_NAME'] : '');
if ($name !== '' && function_exists('iconv')) {
  $u = @iconv('EUC-KR', 'UTF-8//IGNORE', $name);
  if ($u !== false) $name = $u;
}
echo json_encode(array('id' => $id, 'name' => $name, 'exp' => $exp, 'token' => 'gw.' . $id . '.' . $exp . '.' . $sig));
`;

export default defineConfig(({ command }) => ({
  // 배포 주소가 공용 도메인 아래 경로(https://its.itket.com/ad-insight/)라 파일을 그 경로 기준으로 찾는다.
  // 화면 주소가 /ad-insight/itket/quotes 처럼 깊어져도 같다. 개발 서버도 같은 경로(localhost:2000/ad-insight/)로 연다
  base: APP_BASE,
  // 로컬 개발 서버에서는 배포본과 헷갈리지 않게 -dev 를 붙인다
  define: {
    __APP_RELEASE__: JSON.stringify(command === 'serve' ? `${release.tag}-dev` : release.tag),
    __APP_COMMIT__: JSON.stringify(release.commit),
    __GW_AUTH__: JSON.stringify(GW_AUTH),
  },
  css: {
    postcss: { plugins: [hoverOnlyOnPointerDevices] },
  },
  plugins: [
    react(),
    {
      name: 'serve-local-data',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (LOCAL_DATA_URL.test(req.url || '')) {
            const filePath = path.resolve(__dirname, 'data/latest.json');
            if (fs.existsSync(filePath)) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              fs.createReadStream(filePath).pipe(res);
              return;
            }
          }
          next();
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (LOCAL_DATA_URL.test(req.url || '')) {
            const filePath = path.resolve(__dirname, 'data/latest.json');
            if (fs.existsSync(filePath)) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              fs.createReadStream(filePath).pipe(res);
              return;
            }
          }
          next();
        });
      },
      closeBundle() {
        const src = path.resolve(__dirname, 'data/latest.json');
        const destDir = path.resolve(__dirname, 'dist/data');
        // cafe24 빌드에는 로컬 데이터 스냅숏을 넣지 않는다 (올리면 로그인 없이 받을 수 있게 됨)
        if (fs.existsSync(src) && !process.env.APP_BASE) {
          fs.mkdirSync(destDir, { recursive: true });
          fs.copyFileSync(src, path.join(destDir, 'latest.json'));
        }
        // GitHub Pages 는 /itket/quotes 같은 경로에 파일이 없으면 404.html 을 준다 — 같은 앱을 띄워 주소로 화면을 고른다
        const indexHtml = path.resolve(__dirname, 'dist/index.html');
        if (fs.existsSync(indexHtml)) fs.copyFileSync(indexHtml, path.resolve(__dirname, 'dist/404.html'));
        // cafe24(Apache)는 404.html 대신 .htaccess 로 같은 일을 한다
        if (process.env.APP_BASE) fs.writeFileSync(path.resolve(__dirname, 'dist/.htaccess'), htaccessOf(APP_BASE));
        if (GW_AUTH) fs.writeFileSync(path.resolve(__dirname, 'dist/gw-auth.php'), GW_AUTH_PHP);
      },
    },
  ],
  server: {
    port: 2000,
    strictPort: true,
  },
  preview: {
    port: 2000,
    strictPort: true,
  },
}));
