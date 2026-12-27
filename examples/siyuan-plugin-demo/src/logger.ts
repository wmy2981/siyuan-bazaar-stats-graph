/**
 * 带插件前缀的集中日志模块。
 * 详细日志默认关闭，仅在用户开启调试开关后输出；错误与关键状态变化始终记录。
 */

const PREFIX = "[siyuan-bazaar-stats-demo]";

let debugEnabled = false;

export function setDebugLogging(enabled: boolean): void {
    debugEnabled = Boolean(enabled);
}

export function logDebug(message: string, ...args: unknown[]): void {
    if (!debugEnabled) {
        return;
    }
    console.debug(`${PREFIX} ${message}`, ...args);
}

export function logInfo(message: string, ...args: unknown[]): void {
    console.info(`${PREFIX} ${message}`, ...args);
}

export function logWarn(message: string, ...args: unknown[]): void {
    console.warn(`${PREFIX} ${message}`, ...args);
}

export function logError(message: string, ...args: unknown[]): void {
    console.error(`${PREFIX} ${message}`, ...args);
}
