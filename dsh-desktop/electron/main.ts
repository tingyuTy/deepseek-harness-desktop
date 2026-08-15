import { ElectronEgg } from 'ee-core';
import { Lifecycle } from './preload/lifecycle';
import { preload } from './preload';

/**
 * electron-egg 主进程入口：注册生命周期钩子后启动框架。
 *
 * 生命周期顺序（由 ee-core 决定）：
 *   ready → window-ready → preload → electron-app-ready，退出时 before-close。
 */
const app = new ElectronEgg();
const life = new Lifecycle();

app.register('ready', life.ready);
app.register('electron-app-ready', life.electronAppReady);
app.register('window-ready', life.windowReady);
app.register('before-close', life.beforeClose);
app.register('preload', preload);

app.run();
