import { ConfigProvider } from 'tabby-core'

export type WSLShutdownTrigger = 'exit' | 'lastTab' | 'both'
export type WSLShutdownMode = 'shutdown' | 'terminate'

export interface WSLShutdownOptions {
    enabled: boolean
    trigger: WSLShutdownTrigger
    mode: WSLShutdownMode
    onlyWSL2: boolean
    delaySeconds: number
}

/** @hidden */
export class WSLShutdownConfigProvider extends ConfigProvider {
    defaults = {
        wslShutdown: {
            enabled: true,
            trigger: 'exit',
            mode: 'shutdown',
            onlyWSL2: true,
            delaySeconds: 2,
        },
    }

    platformDefaults = {}
}
