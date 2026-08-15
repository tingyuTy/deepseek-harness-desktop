import { logger } from 'ee-core/log';

/**
 * preload 生命周期钩子：框架在创建主窗口后触发。本壳没有需要注入渲染进程的
 * 桥接代码（renderer 是远程 dsh web 页面），保留一个空实现占位。
 */
export function preload(): void {
  logger.info('[preload] dsh-desktop preload');
}
