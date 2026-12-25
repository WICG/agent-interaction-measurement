# Tests for `"tool-call"`

These [web platform tests](https://web-platform-tests.org/) check the `"tool-call"` entry in [the draft](../index.bs). They're tentative. Once the group agrees on the entry, they can move to the WPT repository.

## Run them

The browser needs WebMCP with `window.toolManager` and `ToolSource`, which Chrome has from 162.0.8220.0 on. The tests also need a checkout of WPT, with `agent-interaction-measurement` at the top of it:

```sh
cd tests
git clone --depth 1 https://github.com/web-platform-tests/wpt
cp -R agent-interaction-measurement wpt/
cd wpt
```

**In a browser that has the entry.** Pass the paths of the browser and its ChromeDriver. WPT turns on Chromium's experimental features. In this [Chromium patch](https://github.com/adityareddy-dev/agent-interaction-timing/tree/main/harness/tool-call) the entry is one of them.

```sh
./wpt run --test-types testharness \
  --binary /path/to/headless_shell --webdriver-binary /path/to/chromedriver \
  headless_shell agent-interaction-measurement
```

For a full browser, replace the last `headless_shell` with `chrome`.

**With a script that adds the entry.** `--inject-script` runs a file before the scripts of every page. Download [this script](https://raw.githubusercontent.com/adityareddy-dev/agent-interaction-timing/main/packages/agent-interaction-timing/dist/tool-call.js), which works in Chrome 162 and later. WPT downloads the browser and its driver:

```sh
./wpt run --test-types testharness \
  --install-browser --channel canary --inject-script /path/to/tool-call.js \
  chrome agent-interaction-measurement
```

A script can't know who made a call, so five subtests report `PRECONDITION_FAILED`. It never learns about input that the browser couldn't read, so two fail. The other 69 pass.

Add `--log-mach - --log-mach-verbose` to list every subtest. If Chrome stops with "No usable sandbox!" on Linux, add `--binary-arg=--no-sandbox`.

## What they check

| File | What it checks |
| --- | --- |
| `tool-call-interface` | The entry type, the interface and its attributes. |
| `tool-call-success` | A call that returns a result, overlapping calls and nested calls. |
| `tool-call-error` | A callback that throws or rejects, or returns something that can't be sent back. |
| `tool-call-cancelled` | A call that the caller aborts, or whose caller goes away. |
| `tool-call-invalid-input` | Input that the tool's document can't read. |
| `tool-call-no-entry` | The calls that don't get an entry. |
| `tool-call-caller` | `caller` and `callerOrigin`, for calls from a page and from a frame on another site. |
| `tool-call-other-documents` | Only the document that registered the tool gets the entry. |
| `tool-call-timing` | What `startTime` and `duration` cover, the clock and its resolution. |
| `tool-call-observer` | Buffered entries, and `entryTypes` with several types. |
| `tool-call-buffer-limit` | The limit of 150 buffered entries. |
| `tool-call-not-an-interaction` | A call has no Event Timing entry and isn't counted as an interaction. |
| `tool-call-insecure-context` | Nothing is exposed in an insecure context. |

The draft lets a browser answer `"unknown"` for any call. Where it does, the `caller` tests report that the feature isn't supported (`PRECONDITION_FAILED`). They don't fail.

## What they don't check

- Calls from a browser agent. A test has no way to make one yet.
- Calls from an extension. The draft leaves open what `caller` is when a content script calls a tool.
- Calls from developer tools, where `caller` is `"unknown"`. A page can't make one.
- Calls to declarative tools. The draft leaves them out for now.
- Calls that are running when the page goes into the back/forward cache. The draft leaves open what happens to them.
- `navigationId`. Performance Timeline sets it for every entry.
