/**
 * ee-bin 配置（electron-egg 的开发 / 构建 / 打包命令行工具）。
 *
 * 本桌面壳没有前端（renderer 直接加载 dsh web 的 URL），所以只有：
 *   - dev.electron   本地开发 + 热重载
 *   - build.electron 把 electron/ 打包成 public/electron/main.js
 *   - build.mac / mac_arm64 / win  调用 electron-builder 出绿色包（zip / portable）
 *   - start          生产模式启动
 */
module.exports = {
  dev: {
    electron: {
      directory: './',
      cmd: 'electron',
      args: ['.', '--env=local'],
      watch: true,
      delay: 1000,
    },
  },

  build: {
    electron: {
      bundleType: 'bundle',
      external: [],
      sourcemap: false,
      minify: false,
      drop: [],
      keepNames: false,
      legalComments: 'none',
      define: {},
      copy: [],
      format: 'cjs',
    },
    mac: {
      directory: './',
      cmd: 'electron-builder',
      args: ['--config=./cmd/builder-mac.json', '-m'],
    },
    mac_arm64: {
      directory: './',
      cmd: 'electron-builder',
      args: ['--config=./cmd/builder-mac.json', '-m', '--arm64'],
    },
    win: {
      directory: './',
      cmd: 'electron-builder',
      args: ['--config=./cmd/builder.json', '-w=portable', '--x64'],
    },
  },

  start: {
    directory: './',
    cmd: 'electron',
    args: ['.', '--env=prod'],
  },
};
