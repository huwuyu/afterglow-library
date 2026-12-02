#!/usr/bin/env bash
# 兼容旧入口：等同于 scripts/start.sh（支持 --stop、--no-open）。
exec "$(cd "$(dirname "$0")" && pwd)/start.sh" "$@"
