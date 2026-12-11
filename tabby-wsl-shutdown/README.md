# Tabby WSL 自动关机插件

当你用完 Tabby 后，自动执行 `wsl --shutdown` 或 `wsl --terminate`，让 WSL 2 不再占用内存。
插件**只在本开过 WSL 终端的 Tabby 运行里生效**——如果这次只开了 PowerShell 标签，绝不会动你在别处启动的发行版。

## 设置项（设置 → WSL 自动关机，仅 Windows 显示）

| 选项 | 可选值 | 说明 |
| --- | --- | --- |
| 关闭 Tabby 时关闭 WSL | 开/关 | 总开关 |
| 触发时机 | 关闭 Tabby 窗口 / 关闭最后一个 WSL 标签 / 两者都 | 选择什么事件触发关闭 |
| 执行命令 | `wsl --shutdown` / `wsl --terminate` | `shutdown` 停止所有发行版和 WSL2 虚拟机；`terminate` 只停止 Tabby 用过的发行版 |
| 仅在用过 WSL2 发行版时执行 | 开/关 | 保护 `--shutdown`：Tabby 里只开过 WSL1 或没开过 WSL 时绝不执行 |
| 关机延迟（秒） | 0-60 | 宽限期；期间重新打开 WSL 标签会自动取消本次关闭 |

## 判定逻辑

- 标签算不算 WSL：看 profile 的启动命令是不是 `wsl.exe`（`wsl`、`wsl.exe`、任意路径、大小写均匹配）。
  `bash.exe`（Git Bash、Cygwin）永远不会匹配。
- 发行版名：优先取 profile 的 `-d/--distribution` 参数；否则用内置 WSL shell provider 为 WSL2 profile
  写入的 `\\wsl$\<名称>` fsBase。
- "用过 WSL2"的确认：优先由 fsBase 同步判定；不带 fsBase 的 profile 则解析
  `wsl.exe --list --verbose`（UTF-16LE 编码、与系统语言无关），结果缓存 30 秒。
