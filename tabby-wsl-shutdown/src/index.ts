/* eslint-disable @typescript-eslint/no-extraneous-class */
import { NgModule } from '@angular/core'
import { CommonModule } from '@angular/common'
import { FormsModule } from '@angular/forms'
import { ConfigProvider } from 'tabby-core'
import { SettingsTabProvider } from 'tabby-settings'

import { WSLShutdownConfigProvider } from './config'
import { WSLShutdownSettingsTabProvider } from './settings'
import { WSLShutdownService } from './services/wslShutdown.service'
import { WSLShutdownSettingsTabComponent } from './components/wslShutdownSettingsTab.component'

@NgModule({
    imports: [
        CommonModule,
        FormsModule,
    ],
    declarations: [
        WSLShutdownSettingsTabComponent,
    ],
    providers: [
        { provide: ConfigProvider, useClass: WSLShutdownConfigProvider, multi: true },
        { provide: SettingsTabProvider, useClass: WSLShutdownSettingsTabProvider, multi: true },
    ],
})
export default class WSLShutdownModule {
    // 在模块构造时实例化服务，接通标签跟踪与窗口关闭钩子。
    constructor (_wslShutdown: WSLShutdownService) { }
}
