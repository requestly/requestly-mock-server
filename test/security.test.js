// Run with `npm test` (builds first). Uses Node's built-in test runner against
// the compiled build, so it needs no extra dependencies.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { redactQueryParams, redactUrl } = require("../build");
const { validatePassword, getEffectiveLatency, DEFAULT_MAX_LATENCY } = require("../build/core/utils/mockProcessor");
const { renderTemplate } = require("../build/core/utils/templating");
const { FileLogSink } = require("../build/test/dummy/FileLogSink");

test("redactQueryParams hides the mock password and keeps other params", () => {
  const query = { rq_password: "s3cret", other: "x", list: ["a", "b"] };
  assert.deepEqual(redactQueryParams(query), { rq_password: "[REDACTED]", other: "x", list: ["a", "b"] });
  assert.equal(query.rq_password, "s3cret", "the original object is not modified");
  assert.deepEqual(redactQueryParams({ "rq_password[]": "s3cret" }), { "rq_password[]": "[REDACTED]" });
  assert.deepEqual(redactQueryParams(undefined), {});
});

test("redactUrl hides the mock password in every form and keeps the rest of the URL", () => {
  assert.equal(redactUrl("/m/secure?rq_password=s3cret&other=x"), "/m/secure?rq_password=[REDACTED]&other=x");
  assert.equal(redactUrl("/m/a?x=1&rq%5Fpassword=s3cret#h"), "/m/a?x=1&rq%5Fpassword=[REDACTED]#h");
  assert.equal(redactUrl("/m/a?rq_password[]=s3cret&rq_password=s3cret"), "/m/a?rq_password[]=[REDACTED]&rq_password=[REDACTED]");
  // Express's query parser reads `[rq_password]` as `rq_password`.
  assert.equal(redactUrl("/m/a?%5Brq_password%5D=s3cret"), "/m/a?%5Brq_password%5D=[REDACTED]");
  assert.equal(redactUrl("/m/a?[rq_password][x]=s3cret"), "/m/a?[rq_password][x]=[REDACTED]");
  assert.equal(redactUrl("/m/a?rq_password_hint=keep"), "/m/a?rq_password_hint=keep");
  assert.equal(redactUrl("/m/a?a=1"), "/m/a?a=1");
  assert.equal(redactUrl("/m/a"), "/m/a");
});

test("validatePassword accepts and rejects exactly as a strict comparison", () => {
  const strict = (saved, request) => !saved || (!!request && saved === request);
  const cases = [
    ["abc", "abc"], ["abc", "abd"], ["abc", "ab"], ["abc", ""], ["abc", undefined], ["abc", ["abc"]],
    ["", "x"], [undefined, "x"], ["pässwörd", "pässwörd"], ["😀x", "😁x"], ["\uD800", "�"], ["\uD800", "\uD800"],
    [1234, "1234"], [1234, 1234],
  ];
  for (const [saved, request] of cases) {
    assert.equal(validatePassword(saved, request), strict(saved, request), JSON.stringify([saved, request]));
  }
});

test("getEffectiveLatency caps the latency and ignores invalid values", () => {
  assert.equal(DEFAULT_MAX_LATENCY, 5000);
  assert.equal(getEffectiveLatency(300), 300);
  assert.equal(getEffectiveLatency(4999), 4999);
  assert.equal(getEffectiveLatency(6000), 5000);
  assert.equal(getEffectiveLatency(2147483647), 5000);
  assert.equal(getEffectiveLatency("3000"), 3000);
  for (const invalid of [-5, NaN, Infinity, "abc", null, undefined]) {
    assert.equal(getEffectiveLatency(invalid), 0, String(invalid));
  }
  assert.equal(getEffectiveLatency(6000, 1000), 1000);
  assert.equal(getEffectiveLatency(6000, 20000), 6000);
  assert.equal(getEffectiveLatency(6000, NaN), 5000);
});

test("templates render helpers on one or several lines", () => {
  const params = { urlParams: { id: "42" }, method: "POST", statusCode: 201, headers: { "x-test": "hello" } };
  assert.equal(renderTemplate("{\"id\":\"{{ urlParam 'id' }}\",\n\"m\":\"{{ method }}\"}", params), "{\"id\":\"42\",\n\"m\":\"POST\"}");
  assert.equal(renderTemplate("{{header\n'x-test'}}", params), "hello");
  assert.equal(renderTemplate("<h1>{{method}}</h1>\n<p>{{ header 'x-test' }}</p>", params), "<h1>POST</h1>\n<p>hello</p>");
  assert.equal(renderTemplate("{{ urlParam\n'id'\n}} done", params), "42 done");
});

test("expressions that are not helpers stay literal on one line, as before", () => {
  const params = { urlParams: {}, method: "GET", statusCode: 200, headers: { "x-internal-token": "secret123", "x-inject": "<img src=x>" } };
  assert.equal(renderTemplate("{{lookup headers 'x-internal-token'}}", params), "{{lookup headers 'x-internal-token'}}");
  assert.equal(renderTemplate("{{{header 'x-inject'}}}", params), "{{{header 'x-inject'}}}");
  assert.equal(renderTemplate("{{foo}} and {{ urlParam 'name' }}", params), "{{foo}} and {{ urlParam 'name' }}");
});

test("a template that would run anything but a known helper is refused", () => {
  const params = { urlParams: {}, method: "GET", statusCode: 200, headers: { "x-internal-token": "secret123", "x-inject": "<img src=x>" } };
  const refused = { message: "Mock template contains an unsupported expression" };
  // Split across lines, so the single-line escaping doesn't see it.
  assert.throws(() => renderTemplate("{{lookup\nheaders 'x-internal-token'}}", params), refused);
  assert.throws(() => renderTemplate("{{headers.[x-internal-token]\n}}", params), refused);
  assert.throws(() => renderTemplate("{{{header\n'x-inject'}}}", params), refused);
  assert.throws(() => renderTemplate("{{#each\nheaders}}x{{/each\n}}", params), refused);
  // A backslash before it: escaping adds a second one, which Handlebars reads as live.
  assert.throws(() => renderTemplate("\\{{lookup headers 'x-internal-token'}}", params), refused);
  assert.throws(() => renderTemplate("\\\\{{lookup headers 'x-internal-token'}}", params), refused);
  assert.throws(() => renderTemplate("{{a}}\\{{lookup headers 'x-internal-token'}}", params), refused);
  // A helper name followed by `/x` is the property path `header/x`, not the helper.
  assert.throws(() => renderTemplate("{{header /x}}", params), refused);
  // A nested call to anything but a known helper runs before the outer helper.
  assert.throws(() => renderTemplate("{{method (log headers.[x-internal-token])}}", params), refused);
  assert.throws(() => renderTemplate("{{header 'x' (lookup headers 'x-internal-token')}}", params), refused);
  assert.throws(() => renderTemplate("{{header 'x' fallback=(log 'a')}}", params), refused);
});

test("helper calls with literal, path or nested helper arguments still render", () => {
  const params = { urlParams: { id: "x-test" }, method: "GET", statusCode: 200, headers: { "x-test": "hello" } };
  assert.equal(renderTemplate("{{header \"x-name\" \"fallback\"}}", params), "fallback");
  assert.equal(renderTemplate("{{header (urlParam 'id')}}", params), "hello");
  assert.equal(renderTemplate("{{header 'x-missing' method}}", params), "GET");
});

test("backslashes before a helper keep their Handlebars meaning", () => {
  const params = { urlParams: {}, method: "GET", statusCode: 200, headers: {} };
  assert.equal(renderTemplate("\\{{method}}", params), "{{method}}");
  assert.equal(renderTemplate("\\\\{{method}}", params), "\\GET");
  assert.equal(renderTemplate("\\{{lookup\nheaders 'x'}}", params), "{{lookup\nheaders 'x'}}");
});

test("comments render nothing, as before", () => {
  const params = { urlParams: {}, method: "GET", statusCode: 200, headers: { authorization: "Bearer tok" } };
  assert.equal(renderTemplate("{{! example:\n\\{{header 'authorization'}}", params), "");
  assert.equal(renderTemplate("{{! note\nmore}} after", params), " after");
  assert.equal(renderTemplate("{{!-- a\n {{lookup headers 'authorization'}} --}} after", params), " after");
});

test("FileLogSink keeps every log file inside its directory", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mock-server-sink-"));
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    const sink = new FileLogSink();
    for (const mockId of ["mock-1", "../escape", "sub/../../nested", path.join(os.tmpdir(), "absolute")]) {
      await sink.sendLog({ mockId, HarEntry: { mockId } });
    }
    assert.deepEqual(fs.readdirSync(dir).sort(), ["absolute.log", "escape.log", "mock-1.log", "nested.log"]);
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("HTML mocks are refused and other mocks keep their content type", () => {
  const { toServableMockResponse, HTML_NOT_SUPPORTED_MESSAGE } = require("../build/core/utils/responseHeaders");
  const html = "<script>alert(1)</script>";
  for (const contentType of ["text/html", "TEXT/HTML; charset=UTF-8", " application/xhtml+xml "]) {
    const servable = toServableMockResponse({ statusCode: 200, headers: { "Content-Type": contentType }, body: html, metadata: { mockId: "m" } });
    assert.equal(servable.statusCode, 403);
    assert.equal(servable.body, HTML_NOT_SUPPORTED_MESSAGE);
    assert.deepEqual(servable.headers, { "Content-Type": "text/plain; charset=utf-8" });
    assert.deepEqual(servable.metadata, { mockId: "m" });
  }
  for (const contentType of ["application/json", "text/plain", "application/javascript", "text/css", "application/xml", "image/svg+xml"]) {
    const response = { statusCode: 201, headers: { "content-type": contentType, "x-custom": "1" }, body: "b" };
    assert.deepEqual(toServableMockResponse(response), response);
  }
});

test("a mock without a content type is sent as text/plain, and Service-Worker-Allowed is dropped", () => {
  const { toServableMockResponse } = require("../build/core/utils/responseHeaders");
  assert.deepEqual(toServableMockResponse({ statusCode: 200, headers: {}, body: "<b>x</b>" }).headers, { "Content-Type": "text/plain; charset=utf-8" });
  assert.deepEqual(toServableMockResponse({ statusCode: 200, headers: { "content-type": "" }, body: "x" }).headers, { "Content-Type": "text/plain; charset=utf-8" });
  const servable = toServableMockResponse({ statusCode: 200, headers: { "content-type": "application/json", "Service-Worker-Allowed": "/", "Set-Cookie": "sid=1" }, body: "{}" });
  assert.deepEqual(servable.headers, { "content-type": "application/json", "Set-Cookie": "sid=1" });
});

test("every mock response gets nosniff and a sandbox CSP after the author's headers", async () => {
  const { MockServer } = require("../build");
  const mock = (id, headers, body) => ({ id, name: id, method: "GET", endpoint: id, responses: [{ id: "r", latency: 0, statusCode: 200, headers, body }] });
  const mocks = {
    json: mock("json", { "content-type": "application/json", "Content-Security-Policy": "default-src 'self'", "X-Content-Type-Options": "off", "Set-Cookie": "sid=1" }, "{\"a\":1}"),
    page: mock("page", { "content-type": "text/html" }, "<script>alert(1)</script>"),
  };
  const config = {
    src: {
      getMockSelectorMap: async () => ({ json: { endpoint: "json", method: "GET" }, page: { endpoint: "page", method: "GET" } }),
      getMock: async (id) => mocks[id] || null,
    },
  };
  const originalLog = console.log;
  const originalDebug = console.debug;
  console.log = console.debug = () => {};
  const listener = new MockServer({ storageConfig: config, pathPrefix: "/m" }).app.listen(0);
  try {
    await new Promise((resolve) => listener.once("listening", resolve));
    const base = `http://127.0.0.1:${listener.address().port}/m`;

    const json = await fetch(`${base}/json`);
    assert.equal(json.status, 200);
    assert.equal(await json.text(), "{\"a\":1}");
    assert.equal(json.headers.get("x-content-type-options"), "nosniff");
    assert.equal(json.headers.get("content-security-policy"), "default-src 'self', sandbox");
    assert.equal(json.headers.get("set-cookie"), "sid=1");

    const page = await fetch(`${base}/page`);
    assert.equal(page.status, 403);
    assert.match(page.headers.get("content-type"), /^text\/plain/);
    assert.equal((await page.text()).includes("<script>"), false);

    const missing = await fetch(`${base}/nothing-here`);
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get("content-type"), /^text\/plain/);
    assert.equal(missing.headers.get("content-security-policy"), "sandbox");
  } finally {
    listener.close();
    console.log = originalLog;
    console.debug = originalDebug;
  }
});

test("a mock that can't be served gets a 500, and the server keeps serving", async () => {
  const { MockServer } = require("../build");
  const mock = (id, body) => ({ id, name: id, method: "GET", endpoint: id, responses: [{ id: "r", latency: 0, statusCode: 200, headers: { "content-type": "application/json" }, body }] });
  const mocks = {
    refused: mock("refused", "{\"a\":\"{{constructor\n}}\"}"),
    ok: mock("ok", "{\"a\":1}"),
  };
  const config = {
    src: {
      getMockSelectorMap: async () => ({
        refused: { endpoint: "refused", method: "GET" },
        broken: { endpoint: "broken", method: "GET" },
        ok: { endpoint: "ok", method: "GET" },
      }),
      getMock: async (id) => {
        if (id === "broken") {
          throw new Error("storage unavailable");
        }
        return mocks[id] || null;
      },
    },
  };
  const originalLog = console.log;
  const originalDebug = console.debug;
  const originalError = console.error;
  const errors = [];
  console.log = console.debug = () => {};
  console.error = (...args) => errors.push(args.join(" "));
  const listener = new MockServer({ storageConfig: config, pathPrefix: "/m" }).app.listen(0);
  try {
    await new Promise((resolve) => listener.once("listening", resolve));
    const base = `http://127.0.0.1:${listener.address().port}/m`;

    for (const id of ["refused", "broken"]) {
      const res = await fetch(`${base}/${id}`, { signal: AbortSignal.timeout(5000) });
      assert.equal(res.status, 500, id);
      assert.equal(await res.text(), "Mock could not be served", id);
      assert.match(res.headers.get("content-type"), /^text\/plain/, id);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff", id);
      assert.equal(res.headers.get("content-security-policy"), "sandbox", id);
    }
    assert.deepEqual(errors, [
      "Mock request failed: Mock template contains an unsupported expression",
      "Mock request failed: storage unavailable",
    ]);

    const ok = await fetch(`${base}/ok`, { signal: AbortSignal.timeout(5000) });
    assert.equal(ok.status, 200);
    assert.equal(await ok.text(), "{\"a\":1}");
  } finally {
    listener.close();
    console.log = originalLog;
    console.debug = originalDebug;
    console.error = originalError;
  }
});
