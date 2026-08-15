import { app as electronApp, dialog, shell, session, BrowserWindow } from 'electron';
import { logger } from 'ee-core/log';
import { getMainWindow } from 'ee-core/electron';
import { DshHost } from '../service/dsh-host.js';
import { loadConfig } from '../service/dsh-config.js';

let dsh: DshHost | null = null;
let dshReady: Promise<string> | null = null;
let quitting = false;

function fatal(message: string): void {
  logger.error(`[dsh-desktop] ${message}`);
  dialog.showErrorBox('DeepSeek Harness 启动失败', message);
  electronApp.quit();
}

/** 拉起 `dsh web` 子进程（不阻塞框架启动，就绪后由 electronAppReady 导航）。 */
function startDsh(): void {
  let config: ReturnType<typeof loadConfig>;
  try {
    config = loadConfig();
  } catch (error) {
    fatal(error instanceof Error ? error.message : String(error));
    return;
  }
  logger.info(`[dsh-desktop] harness dir: ${config.harnessDir}`);
  logger.info(`[dsh-desktop] launch mode: ${config.launchKind} → ${JSON.stringify(config.command)}`);

  dsh = new DshHost(config, { log: (...args: unknown[]) => logger.info(args.join(' ')) });
  dsh.on('exit', (code: number | null, signal: string | null) => {
    if (quitting) return;
    dialog.showErrorBox(
      'DeepSeek Harness 已停止',
      `dsh 宿主进程意外退出（code ${code}, signal ${signal ?? 'none'}）。`,
    );
    electronApp.quit();
  });

  dshReady = dsh.start();
  dshReady
    .then(url => logger.info(`[dsh-desktop] dsh web ready at ${url}`))
    .catch(error => fatal(error instanceof Error ? error.message : String(error)));
}

/** 主窗口安全护栏：外链交给系统浏览器，窗口始终留在 dsh 源上。 */
function guardWindow(win: BrowserWindow, url: string): void {
  const origin = new URL(url).origin;
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:/i.test(target)) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, target) => {
    if (new URL(target).origin !== origin) {
      event.preventDefault();
      if (/^https?:/i.test(target)) shell.openExternal(target);
    }
  });
}

class Lifecycle {
  /** 框架基础能力就绪：在此异步拉起 dsh web。 */
  async ready(): Promise<void> {
    logger.info('[lifecycle] ready — starting dsh web');
    startDsh();
  }

  /** Electron app 就绪、主窗口已创建：等 dsh 就绪后导航过去。 */
  async electronAppReady(): Promise<void> {
    logger.info('[lifecycle] electron-app-ready');

    // 二次启动聚焦已有窗口。
    electronApp.on('second-instance', () => {
      const win = getMainWindow();
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    });

    // 关窗即退出（含 macOS），确保 dsh 子进程总能被回收；ee-core 默认只在非 macOS 退出。
    electronApp.on('window-all-closed', () => electronApp.quit());

    // 会话日志导出：弹出保存对话框而不是静默写进默认下载目录。
    session.defaultSession.on('will-download', (_event, item) => {
      item.setSaveDialogOptions({ defaultPath: item.getFilename() });
    });

    if (!dshReady) return;
    try {
      const url = await dshReady;
      const win = getMainWindow();
      // 先等启动页加载完成，再导航，避免与 loadServer 的 loadFile 抢导航。
      if (win.webContents.isLoading()) {
        await new Promise<void>(resolve => win.webContents.once('did-finish-load', () => resolve()));
      }
      win.loadURL(url);
      guardWindow(win, url);
    } catch {
      // 失败信息已由 ready() 的 catch 通过 fatal 弹出。
    }
  }

  /** 主窗口已创建（可在此做窗口尺寸调整等）。 */
  async windowReady(): Promise<void> {
    logger.info('[lifecycle] window-ready');
  }

  /** 退出前：优雅停掉 dsh 子进程。 */
  async beforeClose(): Promise<void> {
    logger.info('[lifecycle] before-close');
    quitting = true;
    if (dsh) dsh.stop();
  }
}

export { Lifecycle };
