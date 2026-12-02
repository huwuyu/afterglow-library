#!/usr/bin/env bash
# 拾光 Afterglow · 一键启动
#
#   ./scripts/start.sh            准备环境 → 启动 API → 启动网页 → 打开浏览器
#   ./scripts/start.sh --no-open  启动，但不打开浏览器
#   ./scripts/start.sh --stop     停掉本脚本启动的进程
#
# 环境变量：
#   PORT=8790      网页端口
#   API_PORT=8001  API 端口（前端 lib/api.ts 写死 8001，改动需同步）
#   NSH_BIN=...    指定 nsh 可执行文件
#   NO_OPEN=1      等价于 --no-open
#
# Ctrl+C 会同时停掉 API 和网页。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

RUN_DIR="$ROOT/.run"
LOG_DIR="$RUN_DIR/logs"
API_PID_FILE="$RUN_DIR/api.pid"
WEB_PID_FILE="$RUN_DIR/web.pid"

API_PORT="${API_PORT:-8001}"
WEB_PORT="${PORT:-8790}"
API_URL="http://127.0.0.1:${API_PORT}"
WEB_URL="http://127.0.0.1:${WEB_PORT}"

STARTED_API=0
NSH_PID=""
WATCH_PID=""
OPEN_BROWSER=1

if [ -t 1 ]; then
  C_ACCENT=$'\033[38;5;180m'; C_DIM=$'\033[2m'; C_OK=$'\033[32m'
  C_ERR=$'\033[31m'; C_RESET=$'\033[0m'
else
  C_ACCENT=""; C_DIM=""; C_OK=""; C_ERR=""; C_RESET=""
fi

say() { printf '%s▸%s %s\n' "$C_ACCENT" "$C_RESET" "$*"; }
ok() { printf '%s✓%s %s\n' "$C_OK" "$C_RESET" "$*"; }
die() { printf '%s✗%s %s\n' "$C_ERR" "$C_RESET" "$*" >&2; exit 1; }

api_healthy() {
  local body
  body="$(curl -fsS --max-time 2 "$API_URL/api/health" 2>/dev/null)" || return 1
  case "$body" in
    *'"ok"'*) return 0 ;;
    *) return 1 ;;
  esac
}

port_busy() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

stop_pid() { # pid label [quiet]
  local pid="$1" label="$2" quiet="${3:-}"
  case "$pid" in ''|*[!0-9]*) return 0 ;; esac
  kill -0 "$pid" 2>/dev/null || return 0
  local cmd
  cmd="$(ps -p "$pid" -o command= 2>/dev/null)" || cmd=""
  case "$cmd" in
    "") : ;; # ps 被沙箱或系统限制拦下时，信任自己的 pidfile
    *uvicorn*|*nsh*) ;;
    *) return 0 ;; # pid 已被别的进程复用，别误杀
  esac
  [ -n "$quiet" ] || say "停止 ${label}（pid ${pid}）"
  kill "$pid" 2>/dev/null || true
  local i=0
  while [ "$i" -lt 25 ]; do
    kill -0 "$pid" 2>/dev/null || return 0
    i=$((i + 1))
    sleep 0.2
  done
  kill -9 "$pid" 2>/dev/null || true
}

cleanup() {
  set +eu
  trap - EXIT INT TERM HUP
  if [ -n "$WATCH_PID" ]; then kill "$WATCH_PID" 2>/dev/null || true; fi
  if [ -n "$NSH_PID" ] && kill -0 "$NSH_PID" 2>/dev/null; then
    stop_pid "$NSH_PID" "网页" quiet
  fi
  if [ "$STARTED_API" = 1 ] && [ -f "$API_PID_FILE" ]; then
    stop_pid "$(cat "$API_PID_FILE")" "API" quiet
  fi
  rm -f "$API_PID_FILE" "$WEB_PID_FILE"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

usage() {
  sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
  exit 0
}

DO_STOP=0
for arg in "$@"; do
  case "$arg" in
    --stop) DO_STOP=1 ;;
    --no-open) OPEN_BROWSER=0 ;;
    -h|--help) usage ;;
    *) die "未知参数：${arg}（可用：--stop、--no-open、--help）" ;;
  esac
done
if [ -n "${NO_OPEN:-}" ]; then OPEN_BROWSER=0; fi

if [ "$DO_STOP" = 1 ]; then
  had=0
  if [ -f "$API_PID_FILE" ] || [ -f "$WEB_PID_FILE" ]; then had=1; fi
  stop_pid "$(cat "$API_PID_FILE" 2>/dev/null || true)" "API"
  stop_pid "$(cat "$WEB_PID_FILE" 2>/dev/null || true)" "网页"
  rm -f "$API_PID_FILE" "$WEB_PID_FILE"
  if [ "$had" = 1 ]; then
    ok "已停止。数据库和 .env 没有改动。"
  else
    say "没有本脚本启动的实例在运行。"
  fi
  exit 0
fi

mkdir -p "$LOG_DIR"

# ---------- 1. 找 nsh（早失败，避免白白拉起 API） ----------
NSH_BIN="${NSH_BIN:-}"
if [ -z "$NSH_BIN" ]; then
  for candidate in "$ROOT/../.tools/nsh/bin/nsh" "$ROOT/.tools/nsh/bin/nsh"; do
    if [ -x "$candidate" ]; then NSH_BIN="$candidate"; break; fi
  done
fi
if [ -z "$NSH_BIN" ] && command -v nsh >/dev/null 2>&1; then
  NSH_BIN="$(command -v nsh)"
fi
[ -n "$NSH_BIN" ] || die "没找到 nsh CLI。安装：curl -fsSL https://nsh.dev/install.sh | sh"
# nsh 需要可写的 dev-session 锁目录；优先用项目内 .nsh/cache，避免写到工作区外被拦截。
if [ -z "${NSH_CACHE:-}" ]; then
  export NSH_CACHE="$ROOT/.nsh/cache"
fi
mkdir -p "$NSH_CACHE"

# ---------- 2. Python / 依赖 ----------
ensure_venv() {
  if [ ! -x "$ROOT/.venv/bin/python" ]; then
    say "创建 Python 虚拟环境 .venv …"
    python3 -m venv "$ROOT/.venv" || die "创建 .venv 失败，需要 Python 3.9+"
  fi
  if ! "$ROOT/.venv/bin/python" -c 'import fastapi, uvicorn, httpx, pydantic' >/dev/null 2>&1; then
    say "安装后端依赖（只做一次）…"
    "$ROOT/.venv/bin/python" -m pip install --quiet --upgrade pip
    "$ROOT/.venv/bin/pip" install -r server/requirements.txt
  fi
}

# ---------- 3. API ----------
if api_healthy; then
  ok "API 已在 $API_URL 运行，直接复用"
else
  if port_busy "$API_PORT"; then
    die "端口 $API_PORT 被其他程序占用，但 /api/health 不是拾光。请先释放该端口。"
  fi
  ensure_venv
  say "启动 API …（日志：.run/logs/api.log）"
  "$ROOT/.venv/bin/uvicorn" server.app:app --host 127.0.0.1 --port "$API_PORT" \
    >"$LOG_DIR/api.log" 2>&1 &
  STARTED_API=1
  echo "$!" >"$API_PID_FILE"
  disown "$!" 2>/dev/null || true # 退出时自己收尾，不让 bash 刷 “Terminated”

  ready=0
  i=0
  while [ "$i" -lt 150 ]; do
    if api_healthy; then ready=1; break; fi
    if ! kill -0 "$(cat "$API_PID_FILE")" 2>/dev/null; then break; fi
    i=$((i + 1))
    sleep 0.4
  done
  if [ "$ready" != 1 ]; then
    printf '\n%sAPI 启动失败，最后 20 行日志：%s\n' "$C_ERR" "$C_RESET" >&2
    tail -20 "$LOG_DIR/api.log" >&2 || true
    die "请检查 .env 和 server/requirements.txt 后重试。"
  fi
  ok "API 就绪：$API_URL"
fi

if [ "$API_PORT" != "8001" ]; then
  printf '%s! 前端 lib/api.ts 写死 8001，当前 API 端口 %s 可能连不上。%s\n' \
    "$C_ERR" "$API_PORT" "$C_RESET" >&2
fi

# ---------- 4. 网页就绪后自动开浏览器 ----------
open_when_ready() {
  local i=0
  while [ "$i" -lt 600 ]; do
    if curl -fsS --max-time 2 "$WEB_URL/" >/dev/null 2>&1; then
      if [ "$OPEN_BROWSER" = 1 ]; then
        case "$(uname -s)" in
          Darwin) open "$WEB_URL" >/dev/null 2>&1 || true ;;
          Linux) xdg-open "$WEB_URL" >/dev/null 2>&1 || true ;;
        esac
      fi
      return 0
    fi
    i=$((i + 1))
    sleep 0.5
  done
}

# ---------- 5. nsh 网页（前台，热更新日志直接显示） ----------
if port_busy "$WEB_PORT" && ! curl -fsS --max-time 1 "$WEB_URL/" >/dev/null 2>&1; then
  printf '%s! 端口 %s 已被占用；如果它不是拾光，请用 PORT=其他端口 启动。%s\n' \
    "$C_ERR" "$WEB_PORT" "$C_RESET" >&2
fi

printf '\n  %s拾光 Afterglow%s\n' "$C_ACCENT" "$C_RESET"
printf '  网页  %s\n' "$WEB_URL"
printf '  API   %s\n' "$API_URL"
printf '  %s首次启动会先构建，完成后浏览器自动打开；Ctrl+C 一起停止。%s\n\n' "$C_DIM" "$C_RESET"

if [ "$OPEN_BROWSER" = 1 ]; then
  open_when_ready &
  WATCH_PID=$!
  disown "$WATCH_PID" 2>/dev/null || true
fi

"$NSH_BIN" run . --target web --port "$WEB_PORT" &
NSH_PID=$!
echo "$NSH_PID" >"$WEB_PID_FILE"

set +e
wait "$NSH_PID"
WEB_CODE=$?
set -e
NSH_PID=""

case "$WEB_CODE" in
  0) ok "网页已停止。" ;;
  130|143|129) : ;; # Ctrl+C / kill / 关闭终端：cleanup 已经收尾
  *) die "网页进程退出（退出码 ${WEB_CODE}）。常见原因：nsh 构建报错或端口冲突。" ;;
esac
