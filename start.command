#!/usr/bin/env bash
# 在 Finder 里双击本文件即可启动拾光（macOS 会用「终端」打开）。
# 命令行用法与 scripts/start.sh 相同。
cd "$(dirname "$0")" || exit 1
./scripts/start.sh "$@"
code=$?
if [ "$code" -ne 0 ] && [ "$code" -ne 130 ] && [ "$code" -ne 143 ]; then
  printf '\n启动失败（退出码 %s）。按回车关闭窗口…' "$code"
  read -r _
fi
