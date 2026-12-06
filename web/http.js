/* Single explicit HTTP interception seam replacing stacked window.fetch wrappers. */
(() => {
  async function readJSON(response) {
    if (!response) return null;
    try {
      const target = typeof response.clone === 'function' ? response.clone() : response;
      return await target.json();
    } catch {
      return null;
    }
  }

  function describeTarget(input, baseHref) {
    const rawUrl = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input && typeof input.url === 'string'
          ? input.url
          : '';
    let base = null;
    let url = null;
    try {
      base = new URL(baseHref);
      url = new URL(rawUrl, base);
    } catch {
      url = null;
    }
    const sameOrigin = Boolean(url && base && url.origin === base.origin);
    let pathname = url ? url.pathname : '';
    if (base && (base.protocol === 'file:' || base.origin === 'null')) {
      pathname = pathname.replace(/^\/[A-Za-z]:(?=\/)/, '');
    }
    return { rawUrl, url, pathname, sameOrigin };
  }

  function isResponseLike(value) {
    if (!value || typeof value !== 'object') return false;
    if (typeof Response === 'function' && value instanceof Response) return true;
    return typeof value.status === 'number' && typeof value.ok === 'boolean';
  }

  function createClient(transport, config = {}) {
    if (typeof transport !== 'function') {
      throw new TypeError('GameShelfHTTP requires a fetch transport function.');
    }
    const interceptors = [];
    const getBaseHref = () => (typeof config.baseHref === 'function'
      ? config.baseHref()
      : config.baseHref || (typeof location !== 'undefined' ? location.href : 'http://localhost/'));

    function use(interceptor) {
      if (!interceptor || typeof interceptor !== 'object') {
        throw new TypeError('HTTP interceptor must be an object.');
      }
      if (interceptor.name) {
        const index = interceptors.findIndex(item => item.name === interceptor.name);
        if (index >= 0) interceptors.splice(index, 1);
      }
      interceptors.push(interceptor);
      return () => {
        const index = interceptors.indexOf(interceptor);
        if (index >= 0) interceptors.splice(index, 1);
      };
    }

    function raw(input, init) {
      return transport(input, init);
    }

    async function request(input, init, options = {}) {
      const intercept = options.intercept !== false;
      const maxRetries = options.maxRetries === undefined ? 1 : options.maxRetries;
      if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 1) {
        throw new RangeError('HTTP retries must be 0 or 1.');
      }
      const isRequest = typeof Request === 'function' && input instanceof Request;
      const target = describeTarget(input, getBaseHref());

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const attemptInput = isRequest && init?.body === undefined && attempt < maxRetries && typeof input.clone === 'function'
          ? input.clone()
          : input;
        let headers = null;
        let headersModified = false;

        const ensureHeaders = () => {
          if (!headers) {
            const baseHeaders = init && init.headers !== undefined
              ? init.headers
              : isRequest
                ? input.headers
                : undefined;
            headers = new Headers(baseHeaders);
          }
          return headers;
        };

        const ctx = {
          input,
          init,
          rawUrl: target.rawUrl,
          url: target.url,
          pathname: target.pathname,
          sameOrigin: target.sameOrigin,
          attempt,
          canRetry: attempt < maxRetries,
          intercept,
          readJSON,
          getHeader(name) { return ensureHeaders().get(name); },
          hasHeader(name) { return ensureHeaders().has(name); },
          setHeader(name, value) {
            ensureHeaders().set(name, value);
            headersModified = true;
          },
          deleteHeader(name) {
            ensureHeaders().delete(name);
            headersModified = true;
          }
        };

        const active = interceptors.slice();
        for (const item of active) {
          if (typeof item.prepare === 'function') await item.prepare(ctx);
        }

        const attemptInit = headersModified
          ? (init ? { ...init, headers } : { headers })
          : init;

        let response = await transport(attemptInput, attemptInit);
        let shouldRetry = false;

        for (const item of active) {
          if (typeof item.after !== 'function') continue;
          const outcome = await item.after(ctx, response);
          if (outcome && outcome.retry && ctx.canRetry) {
            shouldRetry = true;
            break;
          }
          if (isResponseLike(outcome)) {
            response = outcome;
          }
        }

        if (!shouldRetry) return response;
      }
    }

    return { fetch: request, raw, use, readJSON, create: createClient };
  }

  if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
    const client = createClient(window.fetch.bind(window));
    window.GameShelfHTTP = client;
    window.fetch = (input, init) => client.fetch(input, init);
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createClient, describeTarget, readJSON };
  }
})();
