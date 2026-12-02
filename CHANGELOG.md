# Changelog

All notable changes to `@requestly/mock-server` are documented in this file.

## 0.3.5 (2026-12-02)

### 🔒 Security Fixes

* **mock:** never serve HTML from a mock: a mock with content type `text/html` or `application/xhtml+xml` gets 403 [RQ-2406] (#46) ([2d56fd4](https://github.com/requestly/requestly-mock-server/commit/2d56fd432820d48d0f186ce4886e74a58d8bae4a))
* **mock:** every mock response gets `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`, set after the author's headers; the author's `Service-Worker-Allowed` header is dropped, and a mock with no content type is sent as `text/plain` [RQ-2406] (#46) ([2d56fd4](https://github.com/requestly/requestly-mock-server/commit/2d56fd432820d48d0f186ce4886e74a58d8bae4a))
* **mock:** a mock that can't be served (a refused template or a storage error) gets a 500 instead of stopping the server [RQ-9412] (#47) ([efdb335](https://github.com/requestly/requestly-mock-server/commit/efdb3350396b582944addc120e09d52e2a65ad88))
* **templating:** refuse a template that would run anything but a known helper, or print a helper's output unescaped [RQ-2404, RQ-2408] (#45) ([eee587e](https://github.com/requestly/requestly-mock-server/commit/eee587eb416731969e374a941b29138823b4092c))
* **mock:** compare the mock password in constant time, and redact `rq_password` from request logs and HAR entries [RQ-2395, RQ-2400, RQ-2402] (#45) ([eee587e](https://github.com/requestly/requestly-mock-server/commit/eee587eb416731969e374a941b29138823b4092c))
* **mock:** cap a mock's latency at `maxLatency` (default 5000 ms) [RQ-2399] (#45) ([eee587e](https://github.com/requestly/requestly-mock-server/commit/eee587eb416731969e374a941b29138823b4092c))
* **FileLogSink:** keep every log file inside the sink's directory [RQ-2420] (#45) ([eee587e](https://github.com/requestly/requestly-mock-server/commit/eee587eb416731969e374a941b29138823b4092c))
* **deps:** bump handlebars to 4.7.10 and path-to-regexp to 0.1.13 [RQ-9394] (#44) ([a50be9d](https://github.com/requestly/requestly-mock-server/commit/a50be9d3a3cd9ff5ac37deecf3469332f9d2493b))

### ✨ Features

* **server:** `MockServer` takes a `maxLatency` option, in ms (default 5000) (#45) ([eee587e](https://github.com/requestly/requestly-mock-server/commit/eee587eb416731969e374a941b29138823b4092c))
* **redact:** `redactUrl` and `redactQueryParams` are exported, for code that logs mock requests (#45) ([eee587e](https://github.com/requestly/requestly-mock-server/commit/eee587eb416731969e374a941b29138823b4092c))

### ⚠️ Behaviour Changes

* An HTML mock gets 403 with a plain-text message instead of the page.
* A mock with no content type, and the server's own 401 and 404 messages, are sent as `text/plain` instead of Express's default `text/html`.
* A latency above `maxLatency` is capped.
* A template the guard refuses gets a 500 `Mock could not be served`.

### 🔧 Chores

* **security:** harden `.npmrc` and patch dev-only vulnerable dependencies [RQ-9393] (#43) ([54763cc](https://github.com/requestly/requestly-mock-server/commit/54763ccd9b3f4e31aa3923c1aeaac34cb57c4fbb))

## 0.3.4 (2026-08-06)

### 🐛 Bug Fixes

* **har:** guard HAR logging when a request matches no mock [RQ-2398] (#40) ([f621659](https://github.com/requestly/requestly-mock-server/commit/f621659eca2d7b564d2b10139fbe8ded339db014))
* **har:** await storeLog so async rejections are caught (#40) ([6f3f3a0](https://github.com/requestly/requestly-mock-server/commit/6f3f3a0f6837d1e91443b84018820994b5166c4d))

### 🔧 Chores

* **deps:** bump handlebars from 4.7.8 to 4.7.9 (#39) ([6879d11](https://github.com/requestly/requestly-mock-server/commit/6879d1146d3861944a77e993130cb00a40496ba6))
