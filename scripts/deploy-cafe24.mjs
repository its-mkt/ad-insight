// cafe24(itketweb.cafe24.com/its/ad-insight/) 배포 — 사무실 PC에서 실행한다
//
//   yarn deploy:cafe24              main(깨끗한 상태)만 올린다
//   yarn deploy:cafe24 --any-branch 다른 브랜치·고친 파일이 있어도 올린다 (확인용)
//   yarn deploy:cafe24 --dry-run    빌드만 하고 올릴 파일 목록을 보여 준다
//   yarn deploy:cafe24 --save-password  비밀번호를 새로 묻고, 접속에 성공하면 이 PC 에 저장한다 (비밀번호를 바꿨을 때)
//
// cafe24 FTP/SFTP 는 "국내에서만 접속 허용"이라 GitHub Actions(해외 서버)에서는 올릴 수 없다.
// 비밀번호 순서: 환경 변수 CAFE24_FTP_PASSWORD → Windows 자격 증명 관리자에 저장한 값(대상 이름 ad-insight-cafe24-sftp)
// → 실행할 때 묻기(화면에 보이지 않음). 물어서 접속에 성공하면 저장할지 묻고, 저장하면 다음부터는 묻지 않는다.
// 저장한 비밀번호가 틀리면 다시 시도하지 않고 멈춘다 (여러 번 틀리면 cafe24 가 접속을 막는다).
// 처음 접속할 때 서버 키 지문을 ~/.ad-insight-cafe24-hostkey 에 저장하고, 다음부터 다르면 멈춘다.

import { execFileSync, execSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import SftpClient from 'ssh2-sftp-client';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const HOST = process.env.CAFE24_FTP_HOST || 'itketweb.cafe24.com';
const USER = process.env.CAFE24_FTP_USER || 'itketweb';
const PORT = Number(process.env.CAFE24_SFTP_PORT || 22);
/** 접속한 폴더(계정 홈) 기준 웹 경로 — 웹 루트 www 아래 its/ad-insight */
const REMOTE_PARENT = 'www/its';
const REMOTE_DIR = `${REMOTE_PARENT}/ad-insight`;
const APP_BASE = '/its/ad-insight/';
const HOSTKEY_FILE = path.join(os.homedir(), '.ad-insight-cafe24-hostkey');
/**
 * 그룹웨어 열람 토큰 서명 비밀값 (gw-auth.php 만 쓴다) — 이 PC 에 한 번 만들어 두고, 서버에는 웹 폴더 밖(계정 홈)에 올린다.
 * 저장소에 넣지 않는다. 수집기 웹앱은 비밀값 없이 gw-auth.php?verify= 로 토큰을 확인한다
 */
const GW_SECRET_FILE = path.join(os.homedir(), '.ad-insight-gw-secret');
const GW_SECRET_REMOTE = 'ad-insight-gw-secret.php';
/** 올리지 않는 것 — data/ 는 로컬 데이터 스냅숏(공개되면 안 됨), 404.html 은 GitHub Pages 전용 */
const SKIP = (rel) => rel === '404.html' || rel.startsWith('data/');

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const savePassword = args.has('--save-password');

/** Windows 자격 증명 관리자 — 저장한 SFTP 비밀번호 (scripts/win-cred.ps1). 값은 화면·로그에 내지 않는다 */
const CRED_TARGET = 'ad-insight-cafe24-sftp';
const credScript = path.join(ROOT, 'scripts', 'win-cred.ps1');
const credCall = (action, input) =>
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', credScript, action, CRED_TARGET, USER], {
    input,
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
  }).toString();
function readSavedPassword() {
  if (process.platform !== 'win32') return '';
  try {
    return credCall('get');
  } catch {
    return ''; // 저장한 값 없음
  }
}
const savedPassword = process.env.CAFE24_FTP_PASSWORD || savePassword ? '' : readSavedPassword();
const run = (cmd, env) => execSync(cmd, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
const git = (cmd) => execSync(`git ${cmd}`, { cwd: ROOT }).toString().trim();

// 1) 올릴 코드 확인 — 운영에는 main 에 합쳐진 것만 올린다
const branch = git('rev-parse --abbrev-ref HEAD');
const dirty = git('status --porcelain');
if (!args.has('--any-branch') && (branch !== 'main' || dirty)) {
  console.error(`✖ main 브랜치의 깨끗한 상태에서만 올립니다 (지금: ${branch}${dirty ? ', 고친 파일 있음' : ''}).`);
  console.error('  확인용으로 지금 상태를 올리려면 --any-branch 를 붙이세요.');
  process.exit(1);
}

// 비밀번호를 물을 수 없는 곳(Claude Code 의 ! 실행 등)이면 Windows 새 콘솔 창에서 다시 실행한다 — 비밀번호는 그 창에서만 입력
if (!dryRun && !process.env.CAFE24_FTP_PASSWORD && !savedPassword && !process.stdin.isTTY) {
  if (process.platform === 'win32' && !process.env.CAFE24_DEPLOY_WINDOW) {
    const rest = process.argv.slice(2).join(' ');
    execSync(`start "cafe24 배포" cmd /k "set CAFE24_DEPLOY_WINDOW=1&& yarn deploy:cafe24 ${rest}"`, { cwd: ROOT, stdio: 'ignore', shell: 'cmd.exe' });
    console.log('▶ 비밀번호 입력용 새 창을 열었습니다. 그 창에서 비밀번호를 입력하면 배포가 이어집니다.');
    process.exit(0);
  }
  console.error('✖ 비밀번호를 물을 수 없는 터미널입니다. 직접 연 터미널에서 실행하거나 CAFE24_FTP_PASSWORD 를 설정하세요.');
  process.exit(1);
}

// 2) cafe24 경로로 빌드 (.htaccess 는 vite.config 가 만든다)
console.log(`▶ 빌드 (APP_BASE=${APP_BASE}, ${branch} ${git('rev-parse --short HEAD')})`);
run('yarn build', { APP_BASE });

const files = [];
(function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    const rel = path.relative(DIST, abs).split(path.sep).join('/');
    if (SKIP(rel)) continue;
    if (ent.isDirectory()) walk(abs);
    else files.push(rel);
  }
})(DIST);
if (!files.includes('index.html') || !files.includes('.htaccess')) {
  console.error('✖ dist 에 index.html 또는 .htaccess 가 없습니다. 빌드를 확인하세요.');
  process.exit(1);
}
// 새 조각 파일(assets)을 먼저, .htaccess 다음, index.html 을 맨 나중에 — 올리는 도중 연 화면이 없는 파일을 찾지 않게
const rank = (rel) => (rel === 'index.html' ? 2 : rel === '.htaccess' ? 1 : 0);
files.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

if (dryRun) {
  console.log(`\n올릴 파일 ${files.length}개 → ${HOST}:${REMOTE_DIR}/`);
  files.forEach((f) => console.log(`  ${f}`));
  process.exit(0);
}

// 3) 비밀번호
async function askHidden(question) {
  if (!process.stdin.isTTY) throw new Error('비밀번호를 물을 수 없는 터미널입니다. CAFE24_FTP_PASSWORD 를 설정하세요.');
  process.stdout.write(question);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  return new Promise((resolve) => {
    let value = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.off('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        process.stdout.write('\n');
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}
/** 한 줄 묻기 (y/N 등) */
async function askLine(question) {
  process.stdout.write(question);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  return new Promise((resolve) => {
    process.stdin.once('data', (d) => {
      process.stdin.pause();
      resolve(String(d).trim());
    });
  });
}
const passwordSource = process.env.CAFE24_FTP_PASSWORD ? 'env' : savedPassword ? 'saved' : 'prompt';
const password = process.env.CAFE24_FTP_PASSWORD || savedPassword || (await askHidden(`${USER}@${HOST} SFTP 비밀번호: `));
if (passwordSource === 'saved') console.log('  이 PC 에 저장한 비밀번호로 접속합니다 (Windows 자격 증명 관리자)');

// 4) 서버 키 확인 (처음 접속 때 저장, 이후 다르면 중단)
const savedKey = fs.existsSync(HOSTKEY_FILE) ? fs.readFileSync(HOSTKEY_FILE, 'utf8').trim() : '';
let firstKey = '';
const hostVerifier = (key) => {
  const fp = `SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;
  if (!savedKey) {
    firstKey = fp;
    return true;
  }
  if (fp !== savedKey) console.error(`✖ 서버 키가 저장된 것과 다릅니다 (저장 ${savedKey}, 지금 ${fp}). 확인 전까지 올리지 않습니다.`);
  return fp === savedKey;
};

// 5) 올리기
const sftp = new SftpClient();
try {
  console.log(`▶ 접속 ${USER}@${HOST}:${PORT}`);
  try {
    await sftp.connect({ host: HOST, port: PORT, username: USER, password, hostVerifier, readyTimeout: 20000 });
  } catch (e) {
    const authFail = /authentication|auth.*fail|All configured authentication methods failed/i.test(String(e?.message || e));
    if (authFail && passwordSource === 'saved') {
      throw new Error('저장한 비밀번호로 로그인하지 못했습니다. 다시 시도하지 않습니다 (여러 번 틀리면 cafe24 가 접속을 막음). 비밀번호를 바꿨다면 직접 연 터미널에서 yarn deploy:cafe24 --save-password 로 새로 저장하세요.');
    }
    throw e;
  }
  // 물어서 받은 비밀번호로 접속에 성공했으면 저장할지 묻는다 (--save-password 면 묻지 않고 저장)
  if (passwordSource === 'prompt' && process.platform === 'win32') {
    const yes = savePassword || /^y(es)?$/i.test(await askLine('  이 PC 에 비밀번호를 저장해 다음부터 묻지 않을까요? (y/N) '));
    if (yes) {
      try {
        credCall('set', `${password}\n`);
        console.log(`  비밀번호를 저장했습니다 (Windows 자격 증명 관리자 > 일반 자격 증명 > ${CRED_TARGET})`);
      } catch {
        console.error('  비밀번호를 저장하지 못했습니다. 배포는 계속합니다.');
      }
    }
  }
  if (firstKey) {
    fs.writeFileSync(HOSTKEY_FILE, `${firstKey}\n`);
    console.log(`  서버 키 지문을 저장했습니다: ${firstKey}`);
  }
  if (!(await sftp.exists(REMOTE_PARENT))) {
    const home = (await sftp.list('.')).map((e) => e.name).join(', ');
    throw new Error(`${REMOTE_PARENT} 폴더가 없습니다 (접속 폴더 목록: ${home}). 웹 경로를 확인하세요.`);
  }
  // 그룹웨어 열람 토큰 비밀값 — 서버에 없을 때만 올린다 (웹 폴더 밖이라 주소로 열 수 없다)
  if (!fs.existsSync(GW_SECRET_FILE)) {
    fs.writeFileSync(GW_SECRET_FILE, `${randomBytes(32).toString('hex')}
`, { mode: 0o600 });
    console.log(`  그룹웨어 토큰 비밀값을 새로 만들었습니다: ${GW_SECRET_FILE}`);
  }
  const gwSecret = fs.readFileSync(GW_SECRET_FILE, 'utf8').trim();
  if (!(await sftp.exists(GW_SECRET_REMOTE))) {
    await sftp.put(Buffer.from(`<?php
// 광고 인사이트 그룹웨어 열람 토큰 서명 비밀값 — scripts/deploy-cafe24.mjs 가 올린다 (gw-auth.php 가 읽는다)
return '${gwSecret}';
`), GW_SECRET_REMOTE);
    console.log(`  ↑ ~/${GW_SECRET_REMOTE} (웹 폴더 밖)`);
  }
  const made = new Set();
  for (const rel of files) {
    const dir = path.posix.dirname(`${REMOTE_DIR}/${rel}`);
    if (!made.has(dir)) {
      await sftp.mkdir(dir, true);
      made.add(dir);
    }
    await sftp.fastPut(path.join(DIST, rel), `${REMOTE_DIR}/${rel}`);
    console.log(`  ↑ ${rel}`);
  }
  // 지난 배포의 assets 는 지우지 않는다 (열려 있던 화면이 늦게 부르는 조각 파일이 사라지지 않게)
  console.log(`✔ ${files.length}개 올림 → https://itketweb.cafe24.com${APP_BASE}`);
} catch (e) {
  console.error(`✖ 배포 실패: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  await sftp.end().catch(() => {});
}
