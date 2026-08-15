import path from 'path';
import type { Config } from 'ee-core';
import { getBaseDir } from 'ee-core/ps';

/**
 * dsh-desktop 业务默认配置。
 *
 * 窗口先加载 public/dist/index.html（启动页），等 dsh web 就绪后，lifecycle
 * 再把主窗口导航到 http://127.0.0.1:<port>。因此 mainServer.indexPath 指向启动页，
 * remote / takeover 均关闭。
 */
export default (): Partial<Config> => {
  return {
    openDevTools: false,
    singleLock: true,
    windowsOption: {
      title: 'DeepSeek Harness',
      width: 1280,
      height: 820,
      minWidth: 720,
      minHeight: 480,
      webPreferences: {
        // 渲染进程是远程的 dsh web 页面，保持安全默认：隔离上下文、禁用 node。
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
      frame: true,
      show: true,
      icon: path.join(getBaseDir(), 'public', 'images', 'logo-256.png'),
    },
    logger: {
      level: 'info',
      timezone: 'Asia/Shanghai',
      name: 'dsh-desktop',
    },
    remote: { enable: false, url: '' },
    socketServer: { enable: false },
    httpServer: { enable: false },
    mainServer: {
      protocol: 'file://',
      indexPath: '/public/dist/index.html',
      options: {},
      takeover: '',
      loadingPage: '',
      channelSeparator: '/',
    },
  };
};
