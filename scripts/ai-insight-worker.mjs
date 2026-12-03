#!/usr/bin/env node
// AI 요약 대기 줄 처리 — 사무실 PC 에서 Windows 작업 스케줄러가 30분마다 실행한다 (등록: scripts/setup-ai-worker.ps1)
// 서버 함수(ai-insight)가 쌓아 둔 '만들 요약' 을 받아 와 Claude Code(구독, `claude -p`)로 쓰고 다시 보낸다 — API 크레딧을 쓰지 않는다.
// 지시문·답 모양은 서버 함수가 함께 내려준다 (서버 함수의 SYSTEM·OUTPUT_SCHEMA 한 벌만 고치면 된다).
//
//   node scripts/ai-insight-worker.mjs           대기 줄 처리 (없으면 바로 끝남)
//   node scripts/ai-insight-worker.mjs --init    이 PC 의 열쇠를 새로 만들어 Windows 자격 증명에 저장하고, DB 에 넣을 SHA-256 값만 출력
//
// 열쇠: Windows 자격 증명 'ad-insight-ai-worker' (scripts/win-cred.ps1) — 화면·로그에 내지 않는다
// 기록: %LOCALAPPDATA%\ad-insight\ai-worker.log
import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FN_URL = 'https://tqxljgmygvanysqnhiar.supabase.co/functions/v1/ai-insight';
const CRED_TARGET = 'ad-insight-ai-worker';
const credScript = path.join(ROOT, 'scripts', 'win-cred.ps1');
/** 한 번에 받아 올 건수 — 15분(서버가 다시 내주는 시간) 안에 끝낼 만큼 */
const BATCH = 6;
/** 한 건에 기다릴 최대 시간 */
const JOB_TIMEOUT_MS = 4 * 60 * 1000;
/** Claude Code 모델 — 구독에서 쓰는 Opus. 바쁘면 Sonnet */
const MODEL = 'opus';
const FALLBACK_MODEL = 'sonnet';

const workDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'ad-insight');
fs.mkdirSync(workDir, { recursive: true });
const logFile = path.join(workDir, 'ai-worker.log');
const lockFile = path.join(workDir, 'ai-worker.lock');

const log = (msg) => {
  const line = `${new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' })} ${msg}\n`;
  process.stdout.write(line);
  try {
    // 기록이 너무 커지면 뒤쪽 절반만 남긴다
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 512 * 1024) {
      const s = fs.readFileSync(logFile, 'utf8');
      fs.writeFileSync(logFile, s.slice(s.length / 2));
    }
    fs.appendFileSync(logFile, line);
  } catch {
    /* 기록 실패는 무시 */
  }
};

const cred = (args, input) =>
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', credScript, ...args], { input, encoding: 'utf8', windowsHide: true });

function readKey() {
  try {
    return cred(['get', CRED_TARGET]).trim();
  } catch {
    return '';
  }
}

if (process.argv.includes('--init')) {
  const key = randomBytes(32).toString('base64url');
  cred(['set', CRED_TARGET, os.hostname()], `${key}\n`);
  console.log(`열쇠를 Windows 자격 증명 '${CRED_TARGET}' 에 저장했습니다.`);
  console.log(`DB 에 넣을 값 (ai_worker_keys.key_hash): ${createHash('sha256').update(key).digest('hex')}`);
  process.exit(0);
}

async function call(key, body) {
  const res = await fetch(FN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-worker-key': key }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`서버 함수 ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

/** Claude Code 로 한 건 쓰기 — 도구·설정·MCP 없이 지시문과 자료만 보내고, 답 모양(JSON 스키마)을 강제한다 */
function runClaude({ system, schema, prompt, model }) {
  const sysFile = path.join(workDir, 'ai-worker-system.txt');
  fs.writeFileSync(sysFile, system);
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY; // 있으면 구독 대신 API 키(크레딧)를 쓰게 된다
  delete env.ANTHROPIC_AUTH_TOKEN;
  const args = [
    '-p',
    '--model', model,
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--no-session-persistence',
    '--output-format', 'json',
    '--system-prompt-file', sysFile,
    '--json-schema', JSON.stringify(schema),
  ];
  return new Promise((resolve, reject) => {
    // 저장소 밖(작업 폴더)에서 실행해 프로젝트 CLAUDE.md 를 읽지 않게 한다
    const child = spawn('claude', args, { cwd: workDir, env, windowsHide: true, shell: false });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('시간 초과'));
    }, JOB_TIMEOUT_MS);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out);
        if (j.is_error || !j.structured_output) throw new Error(String(j.result || j.api_error || '답 없음').slice(0, 200));
        resolve({ result: j.structured_output, model: Object.keys(j.modelUsage || {})[0] || model });
      } catch (e) {
        reject(new Error(e instanceof SyntaxError ? `출력 읽기 실패: ${(err || out).slice(0, 200)}` : e.message));
      }
    });
    child.stdin.end(prompt);
  });
}

async function main() {
  // 이전 실행이 아직 돌고 있으면 건너뛴다 (20분 넘은 잠금은 버려진 것으로 본다)
  if (fs.existsSync(lockFile) && Date.now() - fs.statSync(lockFile).mtimeMs < 20 * 60 * 1000) return;
  fs.writeFileSync(lockFile, String(process.pid));
  try {
    const key = readKey();
    if (!key) {
      log(`열쇠가 없습니다 — node scripts/ai-insight-worker.mjs --init 으로 만들고 DB(ai_worker_keys)에 등록하세요`);
      process.exitCode = 1;
      return;
    }
    const { jobs, system, schema, prompt } = await call(key, { action: 'take', limit: BATCH });
    if (!jobs.length) return;
    log(`대기 ${jobs.length}건 처리 시작`);
    let ok = 0;
    for (const job of jobs) {
      const input = `${prompt}${JSON.stringify(job.facts)}`;
      try {
        let res;
        try {
          res = await runClaude({ system, schema, prompt: input, model: MODEL });
        } catch (e) {
          log(`  ${MODEL} 실패(${e.message}) — ${FALLBACK_MODEL} 로 다시`);
          res = await runClaude({ system, schema, prompt: input, model: FALLBACK_MODEL });
        }
        const saved = await call(key, { action: 'save', cache_key: job.cache_key, result: res.result, model: `${res.model} (Claude Code)` });
        if (!saved.ok) throw new Error(saved.error);
        ok++;
        log(`  저장 ${job.cache_key}`);
      } catch (e) {
        log(`  실패 ${job.cache_key} — ${e.message}`);
        await call(key, { action: 'fail', cache_key: job.cache_key, error: e.message }).catch(() => {});
      }
    }
    log(`끝 — 저장 ${ok} / ${jobs.length}`);
  } catch (e) {
    log(`오류 — ${e.message}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(lockFile, { force: true });
  }
}

main();
