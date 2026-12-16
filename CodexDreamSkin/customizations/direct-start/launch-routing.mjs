import path from 'node:path';
import net from 'node:net';

export function usesProfile(commandLine, profilePath) {
  const match = String(commandLine ?? '').match(/(?:^|\s)(?:"--user-data-dir=([^"]*)"|--user-data-dir=(?:"([^"]*)"|([^\s"]+))|--user-data-dir\s+(?:"([^"]*)"|(\S+)))(?=\s|$)/i);
  const value = match?.slice(1).find(part => part !== undefined);
  return Boolean(value && path.win32.resolve(value).toLowerCase() === path.win32.resolve(profilePath).toLowerCase());
}

export function wallpaperSnapshot(snapshot, profilePath) {
  return {...snapshot, mains: snapshot.mains.filter(main => usesProfile(main.commandLine, profilePath))};
}

export function canBind(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', error => {
      if (['EADDRINUSE', 'EACCES'].includes(error.code)) resolve(false);
      else reject(error);
    });
    server.listen({host: '127.0.0.1', port, exclusive: true}, () => server.close(() => resolve(true)));
  });
}

export async function selectLaunchPort(preferred, available = canBind) {
  const candidates = [...new Set([preferred, ...Array.from({length: 11}, (_, index) => 9335 + index)])];
  for (const port of candidates) {
    if (Number.isInteger(port) && port >= 1024 && port <= 65535 && await available(port)) return port;
  }
  throw new Error('壁纸启动所用的本地端口均不可用（9335–9345），没有关闭任何应用。');
}
