/**
 * 识别 WSL shell 与 WSL2 发行版的工具函数。
 *
 * 这里只声明插件真正会读取的字段，插件因此不必为了检查标签
 * 而引入 tabby-local 的内部实现。
 */
export interface ProfileOptionsLike {
    command?: string | null
    args?: string[] | null
    fsBase?: string | null
}

export interface WSLSession {
    /** 发行版名；profile 使用默认发行版时为 null。 */
    distro: string | null
    /**
     * profile 带有足够信息时（WSL2 profile 的 fsBase 形如 `\\wsl$\...`）为
     * `true`/`false`；否则为 null，需要另行查询。
     */
    isWSL2: boolean | null
}

export interface DistroList {
    versions: Map<string, number>
    defaultDistro: string | null
}

const WSL_COMMAND_RE = /(^|[\\/])wsl(\.exe)?$/i

/** 匹配 `wsl.exe`、带引号的完整路径，或裸命令 `wsl`。 */
export function isWSLCommand (command: unknown): boolean {
    const normalized = String(command ?? '').trim().replace(/^"|"$/g, '')
    return WSL_COMMAND_RE.test(normalized)
}

/**
 * 从 profile 参数中提取 `-d <名称>` / `--distribution <名称>`；
 * 提取不到时回退到 WSL shell provider 写入的 `\\wsl$\<名称>` fsBase。
 */
export function getDistroName (options: ProfileOptionsLike): string | null {
    for (const [index, arg] of (options.args ?? []).entries()) {
        if (arg === '-d' || arg === '--distribution') {
            return options.args?.[index + 1] ?? null
        }
        if (arg.startsWith('--distribution=')) {
            return arg.substring('--distribution='.length)
        }
        if (arg.startsWith('-d=')) {
            return arg.substring('-d='.length)
        }
    }

    const match = /^\\\\wsl\$\\([^\\/]+)/i.exec(options.fsBase ?? '')
    return match?.[1] ?? null
}

/**
 * 内置 WSL shell provider 只为 WSL2 写 `\\wsl$\<发行版>` 形式的 fsBase，
 * WSL1 写的是 `<BasePath>\rootfs`。其它情况需要用 `wsl -l -v` 查询。
 */
export function isWSL2FromOptions (options: ProfileOptionsLike): boolean | null {
    if (options.fsBase) {
        return options.fsBase.startsWith('\\\\wsl$\\')
    }
    return null
}

/**
 * 解析 `wsl.exe --list --verbose` 输出。wsl.exe 写的是 UTF-16LE，
 * 列标题和状态列都与系统语言相关，所以只使用最后两列（状态和版本）
 * 以及可选的行首 `*`。
 */
export function parseDistroList (output: string): DistroList {
    const versions = new Map<string, number>()
    let defaultDistro: string | null = null

    for (const rawLine of output.split(/\r?\n/)) {
        const line = rawLine.replace(/^\uFEFF/, '').trim()
        if (!line) {
            continue
        }

        // 例如 "* Ubuntu-22.04   Running   2" 或 "* Ubuntu-22.04   正在运行   2"
        const match = /^(\*?)\s*(.+?)\s+(\S+)\s+([12])$/.exec(line)
        if (!match) {
            continue
        }

        const name = match[2].trim()
        versions.set(name, Number(match[4]))
        if (match[1] === '*') {
            defaultDistro = name
        }
    }

    return { versions, defaultDistro }
}
