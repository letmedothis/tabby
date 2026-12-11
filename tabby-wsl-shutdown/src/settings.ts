import { Injectable } from '@angular/core'
import { HostAppService, Platform } from 'tabby-core'
import { SettingsTabProvider } from 'tabby-settings'

import { WSLShutdownSettingsTabComponent } from './components/wslShutdownSettingsTab.component'

/** @hidden */
@Injectable()
export class WSLShutdownSettingsTabProvider extends SettingsTabProvider {
    id = 'wsl-shutdown'
    icon = 'power-off'
    title = 'WSL 自动关机'

    constructor (private hostApp: HostAppService) {
        super()
    }

    getComponentType (): any {
        if (this.hostApp.platform === Platform.Windows) {
            return WSLShutdownSettingsTabComponent
        }
    }
}
