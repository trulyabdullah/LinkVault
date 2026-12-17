------formdata-undici-011722201574
Content-Disposition: form-data; name="metadata"

{"main_module":"functionsWorker-0.459300070271796.js"}
------formdata-undici-011722201574
Content-Disposition: form-data; name="functionsWorker-0.459300070271796.js"; filename="functionsWorker-0.459300070271796.js"
Content-Type: application/javascript+module

var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../src/services/eligibility.ts
var policyVersion = "2026-12-17";

// api/linkvault.ts
var maxBody = 24 * 1024 * 1024;
async function readBody(request) {
  if (!request.body || Number(request.headers.get("content-length")) > maxBody) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, text = "";
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBody) {
      void reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  }
}
__name(readBody, "readBody");
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
__name(base64url, "base64url");
function readCookie(request, key) {
  const prefix = "__Host-lv-" + key + "=";
  return request.headers.get("cookie")?.split(/;\s*/).find((s) => s.startsWith(prefix))?.slice(prefix.length) ?? "";
}
__name(readCookie, "readCookie");
async function handleAccount(request, env, send = fetch) {
  const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  const respond = /* @__PURE__ */ __name((data, status = 200) => Response.json(data, { headers, status }), "respond");
  const fail = /* @__PURE__ */ __name((status) => respond({ error: true }, status), "fail");
  const origin = new URL(request.url).origin;
  const mutating = request.method === "POST";
  if (!mutating && request.method !== "GET") return fail(405);
  if (request.headers.get("x-linkvault") !== "1" || request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin" || mutating && (request.headers.get("origin") !== origin || request.headers.get("content-type") !== "application/json")) {
    return fail(403);
  }
  const setCookie = /* @__PURE__ */ __name((key, value, age) => {
    if (!/^[A-Za-z0-9._~-]*$/.test(value) || value.length > 3900) throw new Error("Invalid cookie");
    headers.append("Set-Cookie", "__Host-lv-" + key + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax" + (!value ? "; Max-Age=0" : age ? "; Max-Age=" + age : ""));
  }, "setCookie");
  const clear = /* @__PURE__ */ __name(() => {
    for (const key of ["access", "refresh", "verify", "flow"]) setCookie(key, "");
  }, "clear");
  try {
    const input = mutating ? await readBody(request) : { action: "session" };
    if (!input || typeof input.action !== "string") return fail(400);
    const { action } = input;
    const publicKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
    const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "");
    if (url.protocol !== "https:" || url.href !== url.origin + "/" || !publicKey?.startsWith("sb_publishable_")) return fail(503);
    const api = /* @__PURE__ */ __name((path, token2 = "", body, method = body ? "POST" : "GET") => send(url.origin + path, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(25e3),
      headers: {
        apikey: publicKey,
        "Content-Type": "application/json",
        ...token2 && { Authorization: "Bearer " + token2 },
        ...path.startsWith("/rest/") && { Prefer: "return=representation" }
      },
      ...body && { body: JSON.stringify(body) }
    }), "api");
    const install = /* @__PURE__ */ __name((tokens) => {
      if (!tokens.access_token || !tokens.refresh_token || !tokens.user?.id) throw new Error("Missing session");
      setCookie("access", tokens.access_token);
      setCookie("refresh", tokens.refresh_token);
    }, "install");
    const start = /* @__PURE__ */ __name(async (purpose) => {
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
      setCookie("flow", purpose + "." + verifier, 300);
      const target = new URL("/auth/v1/authorize", url);
      target.search = new URLSearchParams({
        provider: "google",
        redirect_to: origin + "/",
        code_challenge: base64url(new Uint8Array(digest)),
        code_challenge_method: "s256",
        ...purpose === "delete" && { prompt: "select_account" }
      }).toString();
      return target.href;
    }, "start");
    if (action === "start") {
      if (input.eligible !== true || input.terms !== policyVersion) return fail(403);
      return respond({ url: await start("login") });
    }
    const verification = readCookie(request, "verify");
    async function discard(token2) {
      if (token2) await api("/auth/v1/logout?scope=local", token2, {}).catch(() => {
      });
      setCookie("verify", "");
    }
    __name(discard, "discard");
    if (action === "cancel") {
      setCookie("flow", "");
      await discard(verification);
      return respond({});
    }
    if (action === "callback") {
      const [purpose, verifier] = readCookie(request, "flow").split(".");
      setCookie("flow", "");
      if (!verifier || !["login", "delete"].includes(purpose ?? "") || typeof input.code !== "string" || !input.code || input.code.length > 1024) return fail(400);
      const exchange = await api("/auth/v1/token?grant_type=pkce", "", { auth_code: input.code, code_verifier: verifier });
      if (!exchange.ok) return fail(401);
      const tokens = await exchange.json();
      if (purpose === "login") {
        install(tokens);
        return respond({ signedIn: true });
      }
      const primary = readCookie(request, "access");
      const current = primary ? await api("/auth/v1/user", primary) : null;
      if (!current?.ok || (await current.json()).id !== tokens.user.id) {
        await discard(tokens.access_token);
        return fail(409);
      }
      setCookie("verify", tokens.access_token, 300);
      return respond({ ownerId: tokens.user.id });
    }
    let token = readCookie(request, "access");
    const refresh = readCookie(request, "refresh");
    if (action === "logout") {
      if (token) {
        const result2 = await api("/auth/v1/logout?scope=local", token, {});
        if (!result2.ok && ![401, 403, 404].includes(result2.status)) return fail(502);
      }
      clear();
      return respond({});
    }
    if (!token && !refresh) return action === "session" ? respond({ user: null }) : fail(401);
    let auth = token ? await api("/auth/v1/user", token) : null;
    if ((!auth || auth.status === 401 || auth.status === 403) && refresh) {
      const renewed = await api("/auth/v1/token?grant_type=refresh_token", "", { refresh_token: refresh });
      if (!renewed.ok) {
        if (renewed.status >= 500 || renewed.status === 429) return fail(503);
        clear();
        return fail(401);
      }
      const tokens = await renewed.json();
      install(tokens);
      token = tokens.access_token;
      auth = await api("/auth/v1/user", token);
    }
    if (!auth?.ok) return fail(auth && auth.status >= 500 ? 503 : 401);
    const user = await auth.json();
    if (typeof user.id !== "string" || !/^[a-f0-9-]{36}$/i.test(user.id)) return fail(401);
    if (action === "session") return respond({ user: { id: user.id, email: user.email } });
    if (input.ownerId !== user.id) return fail(403);
    if (action === "prepare") {
      const response = await api("/functions/v1/delete-account", token, { action: "prepare" });
      if (!response.ok) return fail(response.status);
      const ticket = await response.json();
      if (ticket.ownerId !== user.id) return fail(403);
      return respond({ ownerId: user.id, challenge: ticket.challenge, expiresAt: ticket.expiresAt, url: await start("delete") });
    }
    if (action === "delete") {
      if (!verification || input.confirmation !== "DELETE" || !input.challenge) return fail(403);
      const verified = await api("/auth/v1/user", verification);
      if (!verified.ok || (await verified.json()).id !== user.id) return fail(403);
      const result2 = await api(
        "/functions/v1/delete-account",
        verification,
        { action: "delete", challenge: input.challenge, confirmation: "DELETE" }
      );
      setCookie("verify", "");
      if (!result2.ok) return fail(result2.status);
      const receipt = await result2.json();
      if (receipt.deleted !== true || receipt.ownerId !== user.id) return fail(502);
      clear();
      return respond({ deleted: true, ownerId: user.id });
    }
    if (!["head", "read", "create", "update"].includes(action)) return fail(400);
    const query = new URLSearchParams({ select: "owner_id,revision,updated_at" + (action === "read" ? ",encrypted_snapshot" : "") });
    if (action !== "create") query.set("owner_id", "eq." + user.id);
    if (action === "update") {
      if (!Number.isSafeInteger(input.revision) || input.revision < 1) return fail(400);
      query.set("revision", "eq." + input.revision);
    }
    const writing = action === "create" || action === "update";
    if (writing && (typeof input.snapshot !== "string" || !/^\\x[0-9a-f]+$/.test(input.snapshot))) return fail(400);
    const result = await api(
      "/rest/v1/vaults?" + query,
      token,
      writing ? { encrypted_snapshot: input.snapshot } : void 0,
      action === "create" ? "POST" : action === "update" ? "PATCH" : "GET"
    );
    if (!result.ok) return fail(result.status);
    const rows = await result.json();
    if (!Array.isArray(rows) || rows.length > 1) return fail(502);
    return respond({ row: rows[0] ?? null });
  } catch {
    return fail(503);
  }
}
__name(handleAccount, "handleAccount");
function onRequest({ request, env }) {
  return handleAccount(request, env);
}
__name(onRequest, "onRequest");

// ../.wrangler/tmp/pages-J3tsAd/functionsRoutes-0.6488380090861567.mjs
var routes = [
  {
    routePath: "/api/linkvault",
    mountPath: "/api",
    method: "",
    middlewares: [],
    modules: [onRequest]
  }
];

// ../../../Users/abdul/AppData/Local/npm-cache/_npx/612146f84f1ddf77/node_modules/path-to-regexp/dist.es2015/index.js
function lexer(str) {
  var tokens = [];
  var i = 0;
  while (i < str.length) {
    var char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str.length) {
        var code = str.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str[j] === "(") {
          count++;
          if (str[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
function parse(str, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
function match(str, options) {
  var keys = [];
  var re = pathToRegexp(str, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
function escapeString(str) {
  return str.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");

// ../../../Users/abdul/AppData/Local/npm-cache/_npx/612146f84f1ddf77/node_modules/wrangler/templates/pages-template-worker.ts
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function getOriginalPathPrefix(requestPath, normalizedPrefix) {
  let end = 0;
  for (let index = 0; index < normalizedPrefix.length; index++) {
    end++;
    if (normalizedPrefix[index] === "/") {
      while (requestPath[end] === "/") {
        end++;
      }
    }
  }
  return requestPath.slice(0, end);
}
__name(getOriginalPathPrefix, "getOriginalPathPrefix");
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  const normalizedRequestPath = requestPath.replace(/\/+/g, "/");
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath) || routeMatcher(normalizedRequestPath);
    const originalMountMatch = mountMatcher(requestPath);
    const mountMatchResult = originalMountMatch || mountMatcher(normalizedRequestPath);
    if (matchResult && mountMatchResult) {
      const path = originalMountMatch ? originalMountMatch.path : getOriginalPathPrefix(requestPath, mountMatchResult.path);
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: /* @__PURE__ */ __name(() => {
            isFailOpen = true;
          }, "passThroughOnException")
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
export {
  pages_template_worker_default as default
};

------formdata-undici-011722201574--
