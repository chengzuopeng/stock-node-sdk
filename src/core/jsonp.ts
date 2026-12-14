import { AbortedError, SdkError, HttpError } from './errors';
import { combineSignals, raceWithAbort } from './abort';

let callbackCounter = 0;

function generateCallbackName(): string {
  return `__stock_sdk_jsonp_${Date.now()}_${callbackCounter++}`;
}

/**
 * 从 JSONP 响应文本中提取 JSON 数据
 * 处理新浪财经的三种 JSONP 格式：
 * - openapi.php: `/*<script>...</script>*\/\ncallback({...})`
 * - jsonp.php:   `/*<script>...</script>*\/\ncallback([...])`
 * - jsonp_v2.php: 同 jsonp.php
 */
export function extractJsonFromJsonp(text: string): unknown {
  let cleaned = text;
  const commentEnd = cleaned.indexOf('*/');
  if (commentEnd !== -1) {
    cleaned = cleaned.slice(commentEnd + 2).trim();
  }

  const parenStart = cleaned.indexOf('(');
  if (parenStart === -1) {
    throw new SdkError({
      code: 'PARSE_ERROR',
      message: 'Invalid JSONP response: no opening parenthesis found',
    });
  }

  const parenEnd = cleaned.lastIndexOf(')');
  if (parenEnd === -1 || parenEnd <= parenStart) {
    throw new SdkError({
      code: 'PARSE_ERROR',
      message: 'Invalid JSONP response: no closing parenthesis found',
    });
  }

  const jsonStr = cleaned.slice(parenStart + 1, parenEnd);
  try {
    return JSON.parse(jsonStr);
  } catch (parseError) {
    throw new SdkError({
      code: 'PARSE_ERROR',
      message: 'Invalid JSONP response: payload is not valid JSON',
      cause: parseError,
    });
  }
}

export interface JsonpOptions {
  /** 超时毫秒数，默认 15000 */
  timeout?: number;
  /** 自定义回调参数名（用于 openapi.php 类接口），默认 'callback' */
  callbackParam?: string;
  /**
   * 回调名嵌入方式：
   * - 'query' : 通过 URL query 参数传入（openapi.php 类）
   * - 'path'  : 嵌入 URL 路径中的 {callback} 占位符（jsonp.php 类）
   * 默认 'query'
   */
  callbackMode?: 'query' | 'path';
  /** 外部取消信号 */
  signal?: AbortSignal;
}

/**
 * Node.js 端 JSONP 请求（fetch + 正则剥离）
 */
export async function jsonpRequest<T = unknown>(url: string, options: JsonpOptions = {}): Promise<T> {
  const {
    timeout = 15000,
    callbackParam = 'callback',
    callbackMode = 'query',
    signal: externalSignal,
  } = options;

  if (externalSignal?.aborted) throw new AbortedError(undefined, undefined, url);

  const cbName = generateCallbackName();
  let finalUrl: string;

  if (callbackMode === 'path') {
    finalUrl = url.replace('{callback}', cbName);
  } else {
    const sep = url.includes('?') ? '&' : '?';
    finalUrl = `${url}${sep}${callbackParam}=${cbName}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const { signal, cleanup } = combineSignals([controller.signal, externalSignal]);

  try {
    const resp = await raceWithAbort(signal, fetch(finalUrl, { signal }));
    if (!resp.ok) {
      throw new HttpError(resp.status, resp.statusText, url);
    }
    const text = await raceWithAbort(signal, resp.text());
    return extractJsonFromJsonp(text) as T;
  } catch (error) {
    if (externalSignal?.aborted && signal?.reason === externalSignal.reason) {
      throw new AbortedError(undefined, undefined, url);
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new SdkError({
        code: 'TIMEOUT',
        message: `JSONP request timed out after ${timeout}ms: ${url}`,
        url,
        details: { timeout },
      });
    }
    if (error instanceof SdkError) {
      throw error;
    }
    // 裸 fetch 路径的非 abort 失败(ECONNREFUSED 'fetch failed' / 服务端断连
    // 'terminated')此前以原始 TypeError 逃逸,破坏「对外只抛 SdkError」契约
    throw new SdkError({
      code: 'NETWORK_ERROR',
      message: `JSONP request failed: ${error instanceof Error ? error.message : String(error)}`,
      url,
      cause: error,
    });
  } finally {
    clearTimeout(timer);
    cleanup();
  }
}
