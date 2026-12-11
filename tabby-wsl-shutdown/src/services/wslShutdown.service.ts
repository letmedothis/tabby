import { execFile } from 'child_process'
import { Injectable } from '@angular/core'
import { AppService, ConfigService, HostAppService, HostWindowService, LogService, Logger, Platform } from 'tabby-core'

import { WSLShutdownOptions } from '../config'
import { DistroList, ProfileOptionsLike, getDistroName, isWSL2FromOptions, isWSLCommand, parseDistroList } from '../wsl'

/** `wsl.exe --list --verbose` 输出的缓存时长。 */
const DISTRO_LIST_CACHE_MS = 30_000

/** 「未指明发行版」的哨兵值：profile 运行 wsl.exe 但没带 -d 参数。 */
const DEFAULT_DISTRO = ''

/**
 * 记录 Tabby 终端用过哪些 WSL 发行版，并在配置的触发时机执行关闭命令。
 *
 * 服务刻意做到：只有本次运行里真的开过 WSL 终端才会碰 WSL——
 * 关掉 PowerShell 标签绝不能误杀用户在别处启动的发行版。
 */
@Injectable({ providedIn: 'root' })
export class WSLShutdownService {
    private logger: Logger

    /** 本次运行中任何 WSL 标签出现过的发行版名。 */
    private usedDistros = new Set<string>()
    /** 当前仍有标签 backed 的发行版名。 */
    private openDistros = new Set<string>()
    /** 本次运行是否开过任何 WSL 标签。 */
    private wslEverUsed = false
    private wsl2Confirmed = false

    private pendingTimer: any = null
    private distroListCache: { data: DistroList, at: number } | null = null

    constructor (
        private app: AppService,
        private config: ConfigService,
        private hostApp: HostAppService,
        private hostWindow: HostWindowService,
        log: LogService,
    ) {
        this.logger = log.create('wsl-shutdown')

        if (!this.supported()) {
            return
        }

        this.app.tabsChanged$.subscribe(() => this.refreshTabs())

        // 点 X 和退出应用最终都会走 close-request；不经过它就销毁的情况
        // （例如最后一个标签关掉后窗口随之关闭）仍会触发 beforeunload。
        this.hostWindow.windowCloseRequest$.subscribe(() => this.onExitTrigger())
        window.addEventListener('beforeunload', () => this.onExitTrigger())
    }

    private supported (): boolean {
        return this.hostApp.platform === Platform.Windows
    }

    private get options (): WSLShutdownOptions {
        return this.config.store.wslShutdown as WSLShutdownOptions
    }

    /** 从当前标签列表重新推导哪些发行版还有打开的标签。 */
    private refreshTabs (): void {
        const nowOpen = new Set<string>()
        for (const tab of this.flattenedTabs()) {
            const distro = this.distroOf(tab)
            if (distro !== null) {
                nowOpen.add(distro)
            }
        }

        const hadOpen = this.openDistros.size > 0
        for (const distro of nowOpen) {
            if (!this.openDistros.has(distro)) {
                this.usedDistros.add(distro)
                // 新开的 WSL 标签会取消待执行的关闭命令。
                this.cancelPending()
            }
        }
        if (nowOpen.size > 0) {
            this.wslEverUsed = true
            if (!this.wsl2Confirmed) {
                void this.confirmWSL2(nowOpen)
            }
        }
        this.openDistros = nowOpen

        if (hadOpen && nowOpen.size === 0) {
            const trigger = this.options.trigger
            if (trigger === 'lastTab' || trigger === 'both') {
                this.schedule(false)
            }
        }
    }

    private flattenedTabs (): any[] {
        const result: any[] = []
        // SplitTabComponent needs to be flattened, but BaseTabComponent does not have a getAllTabs member.
        for (const tab of this.app.tabs as any[]) {
            if (typeof tab.getAllTabs === 'function') {
                result.push(...tab.getAllTabs())
            } else {
                result.push(tab)
            }
        }
        return result
    }

    private optionsOf (tab: any): ProfileOptionsLike|null {
        return tab?.profile?.options ?? null
    }

    /**
     * 返回标签对应的发行版名；未指明发行版时返回 `DEFAULT_DISTRO` 哨兵值；
     * 不是 WSL 终端则返回 null。
     */
    private distroOf (tab: any): string|null {
        const options = this.optionsOf(tab)
        if (!options || !isWSLCommand(options.command)) {
            return null
        }
        return getDistroName(options) ?? DEFAULT_DISTRO
    }

    /** 给定发行版中只要有一个确认是 WSL2 就返回 true。 */
    private async confirmWSL2 (distros: Set<string>): Promise<boolean> {
        // `\\wsl$\<发行版>` 形式的 fsBase 只会出现在 WSL2 profile 上，
        // 这样连 wsl.exe 都不用启动就能确认。
        for (const tab of this.flattenedTabs()) {
            const options = this.optionsOf(tab)
            if (options && isWSL2FromOptions(options)) {
                this.wsl2Confirmed = true
                return true
            }
        }

        const list = await this.getDistroList()
        for (const distro of distros) {
            const name = distro === DEFAULT_DISTRO ? list.defaultDistro : distro
            if (name && list.versions.get(name) === 2) {
                this.wsl2Confirmed = true
                return true
            }
        }
        return false
    }

    private async getDistroList (): Promise<DistroList> {
        if (this.distroListCache && Date.now() - this.distroListCache.at < DISTRO_LIST_CACHE_MS) {
            return this.distroListCache.data
        }

        const data = await new Promise<DistroList>(resolve => {
            // wsl.exe 输出 UTF-16LE；按 UTF-8 解码会让每个名字里都混进 NUL 字节。
            execFile(
                'wsl.exe',
                ['--list', '--verbose'],
                { encoding: 'utf16le', timeout: 5000, windowsHide: true },
                (error, stdout) => {
                    if (error) {
                        this.logger.warn('无法获取 WSL 发行版列表：', error)
                        resolve({ versions: new Map(), defaultDistro: null })
                        return
                    }
                    resolve(parseDistroList(String(stdout)))
                },
            )
        })

        this.distroListCache = { data, at: Date.now() }
        return data
    }

    private cancelPending (): void {
        if (this.pendingTimer) {
            this.logger.info('重新打开了 WSL 标签，取消待执行的关闭命令')
            clearTimeout(this.pendingTimer)
            this.pendingTimer = null
        }
    }

    private onExitTrigger (): void {
        const trigger = this.options.trigger
        if (trigger === 'exit' || trigger === 'both') {
            this.schedule(true)
        }
    }

    /**
     * 在配置的延迟后执行关闭命令，期间若再次出现 WSL 标签则取消。
     *
     * 退出场景下，本次运行用过的所有发行版都会成为目标——即使它们的标签
     * 此刻还开着：窗口马上就要带着它们一起关闭，而 close-request 事件
     * 先于标签销毁触发。
     */
    private schedule (atExit: boolean): void {
        const options = this.options
        if (!options.enabled || !this.wslEverUsed) {
            return
        }

        // `wsl --shutdown` 会停掉所有发行版和整个虚拟机，所以必须确认
        // 本次真的用过 WSL2 发行版；否则按发行版逐个 terminate 才是稳妥做法。
        let shutdown = false
        if (options.mode === 'shutdown') {
            if (options.onlyWSL2 && !this.wsl2Confirmed) {
                this.logger.info('未确认使用过 WSL2 发行版，跳过 wsl --shutdown')
                return
            }
            shutdown = true
        }

        const closedDistros = [...this.usedDistros].filter(distro => !this.openDistros.has(distro))
        const targets = atExit ? [...this.usedDistros] : closedDistros
        if (!shutdown && targets.length === 0) {
            return
        }

        const delay = Math.max(0, (options.delaySeconds ?? 0) * 1000)
        this.logger.info(`${delay} 毫秒后执行 WSL ${options.mode}`, { targets })

        clearTimeout(this.pendingTimer)
        this.pendingTimer = setTimeout(() => {
            this.pendingTimer = null
            if (shutdown) {
                this.exec(['--shutdown'])
                return
            }
            void this.terminateAll(targets)
        }, delay)
    }

    /** 解析哨兵值并核对发行版名后逐个 terminate。 */
    private async terminateAll (distros: string[]): Promise<void> {
        const list = await this.getDistroList()
        const names = new Set<string>()
        for (const distro of distros) {
            const name = distro === DEFAULT_DISTRO ? list.defaultDistro : distro
            if (name && list.versions.has(name)) {
                names.add(name)
            }
        }
        for (const name of names) {
            this.exec(['--terminate', name])
        }
    }

    private exec (args: string[]): void {
        execFile('wsl.exe', args, { timeout: 5000, windowsHide: true }, error => {
            if (error) {
                this.logger.warn(`wsl.exe ${args.join(' ')} 执行失败：`, error)
            } else {
                this.logger.info(`wsl.exe ${args.join(' ')} 执行完成`)
            }
        })
    }
}
