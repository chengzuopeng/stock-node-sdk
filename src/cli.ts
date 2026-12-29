#!/usr/bin/env node
import { CliUsageError, executeCliProcess, type CliSdkFactoryContext } from './cli/index';
import { lastOf, parseBooleanOption } from './cli/dispatch';
import { toCommandSpec } from './spec/derive-cli';
import { NODE_METHOD_SPECS } from './spec/nodeMethods';
import type { ProviderId } from './router';
import { StockNodeSDK, type StockNodeSDKOptions } from './sdk';
import { FileCacheStore } from './storage/fileCacheStore';
import { startMcpServer } from './mcp';

const EXTRA_NODE_COMMANDS = NODE_METHOD_SPECS.map((spec) => toCommandSpec(spec));

const NODE_GLOBAL_FLAGS = ['source', 'proxy', 'cache-dir', 'overseas', 'quality'] as const;
const NODE_BOOLEAN_FLAGS = ['overseas', 'quality'] as const;

const NODE_GLOBAL_HELP_LINES = [
  '      --quality                输出 JSON data 和 meta，含来源、缺失与裁剪信息',
  '      --source <id[,id]>        强制指定数据源（如 tencent / sina / eastmoney / ths / cnbc / nasdaq / sec / hkexnews）',
  '      --proxy <url[,url]>       HTTP/HTTPS 代理 URL（多个用逗号分隔或重复传参）',
  '      --cache-dir <dir>         启用本地磁盘持久化缓存目录',
  '      --overseas=false          关闭 CNBC / Nasdaq / SEC / Alpaca / ECB / FRED（默认开启）',
] as const;

function readCommaStringList(flag: string, raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined;
  const items = Array.isArray(raw) ? raw : [raw];
  const values: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') {
      throw new CliUsageError(`--${flag} 缺少值`);
    }
    for (const part of item.split(',')) {
      const trimmed = part.trim();
      if (trimmed.length > 0) values.push(trimmed);
    }
  }
  if (values.length === 0) {
    throw new CliUsageError(`--${flag} 不能为空`);
  }
  return values;
}

function readNonEmptyString(flag: string, raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  const value = lastOf(raw);
  if (typeof value !== 'string') {
    throw new CliUsageError(`--${flag} 缺少值`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new CliUsageError(`--${flag} 不能为空`);
  }
  return trimmed;
}

function buildNodeSdkOptions({ timeout, rawOptions }: CliSdkFactoryContext): StockNodeSDKOptions {
  const options: StockNodeSDKOptions = {};
  if (timeout !== undefined) options.timeout = timeout;

  const sources = readCommaStringList('source', rawOptions.source);
  if (sources) {
    options.routing = {
      forcedSource: (sources.length === 1 ? sources[0] : sources) as ProviderId | ProviderId[],
    };
  }

  const proxies = readCommaStringList('proxy', rawOptions.proxy);
  if (proxies) {
    options.proxy = proxies.length === 1 ? proxies[0] : proxies;
  }

  const cacheDir = readNonEmptyString('cache-dir', rawOptions['cache-dir']);
  if (cacheDir) {
    options.cache = {
      store: new FileCacheStore({ dir: cacheDir }),
    };
  }

  if (rawOptions.overseas !== undefined) {
    options.overseas = parseBooleanOption('overseas', lastOf(rawOptions.overseas));
  }

  return options;
}

interface TrackedNodeSdk extends StockNodeSDK {
  __cliHasExplicitSource?: boolean;
  __cliQuiet?: boolean;
  __cliRouteCount?: number;
  __cliHttpCount?: number;
}

if (process.argv[2] === 'playground') {
  import('./playground')
    .then((module) => module.startPlayground(process.argv.slice(3)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
} else {
  executeCliProcess(process.argv.slice(2), {
    binName: 'stock-node-sdk',
    extraCommands: EXTRA_NODE_COMMANDS,
    extraGlobalFlags: NODE_GLOBAL_FLAGS,
    extraBooleanFlags: NODE_BOOLEAN_FLAGS,
    extraGlobalHelpLines: NODE_GLOBAL_HELP_LINES,
    extraMcpFlagsHint: '[--source <id>] [--proxy <url>] [--cache-dir <dir>] [--overseas=false]',
    createSdk: (ctx) => {
      const sdkOptions = buildNodeSdkOptions(ctx);
      let routeCount = 0;
      let httpCount = 0;
      const prevHooks = sdkOptions.hooks;
      const sdk = new StockNodeSDK({
        ...sdkOptions,
        onRoute: () => {
          routeCount += 1;
        },
        hooks: {
          ...prevHooks,
          onRequest: (reqCtx) => {
            httpCount += 1;
            prevHooks?.onRequest?.(reqCtx);
          },
        },
      }) as TrackedNodeSdk;
      sdk.__cliHasExplicitSource = ctx.rawOptions.source !== undefined;
      sdk.__cliQuiet = Boolean(ctx.rawOptions.quiet ?? ctx.rawOptions.q);
      Object.defineProperty(sdk, '__cliRouteCount', { get: () => routeCount });
      Object.defineProperty(sdk, '__cliHttpCount', { get: () => httpCount });
      return sdk;
    },
    closeSdk: async (sdk) => {
      const tracked = sdk as TrackedNodeSdk;
      if (
        tracked.__cliHasExplicitSource &&
        !tracked.__cliQuiet &&
        (tracked.__cliRouteCount ?? 0) === 0 &&
        (tracked.__cliHttpCount ?? 0) > 0
      ) {
        process.stderr.write('stock-node-sdk: 提示: 当前命令未使用多源路由，--source 未生效\n');
      }
      await tracked.close();
    },
    startMcp: async (ctx) => {
      const sdkOptions = buildNodeSdkOptions(ctx);
      startMcpServer({
        sdk: sdkOptions,
        quality:
          ctx.rawOptions.quality === undefined
            ? undefined
            : parseBooleanOption('quality', lastOf(ctx.rawOptions.quality)),
      });
      return 0;
    },
  });
}
