// Helpers for the "tool-call" tests. The test frame, tool-frame.html, uses them
// too.
'use strict';

let toolCount = 0;

// Runs `func` as a promise_test in a browser that has "tool-call" entries.
function tool_call_test(func, description) {
  promise_test(t => {
    assert_implements(
        window.ToolSource, 'WebMCP\'s ToolSource is not supported');
    assert_implements(
        PerformanceObserver.supportedEntryTypes.includes('tool-call'),
        '"tool-call" entries are not supported');
    return func(t);
  }, description);
}

// Registers a tool that runs `execute` in the document of `win`, and resolves
// with its name. Without `structured`, the tool has natural language
// properties, so its input and result are JSON.
async function registerTool(t, execute, {
  win = window,
  name = `tool-${++toolCount}`,
  structured = false,
  exposedToOrigins = [],
  signal,
} = {}) {
  const controller = new AbortController();
  t.add_cleanup(() => controller.abort());
  const options = {
    exposedToOrigins,
    signal: signal ? AbortSignal.any([signal, controller.signal]) :
                     controller.signal,
  };
  // The specification takes the options in the second argument. The first
  // implementation takes them in the tool.
  const tool = {name, execute, ...options};
  if (!structured) {
    tool.naturalLanguageProperties = {
      description: `The ${name} tool`,
      inputSchema: {type: 'object'},
      outputSchema: {},
    };
  }
  await win.toolManager.registerTool(tool, options);
  return name;
}

// Resolves with the `Tool` called `name` in the document of `win`. Calls to it
// come from the document of `callerWindow`.
async function findTool(t, name, {
  win = window,
  callerWindow = window,
  fromOrigins = [],
} = {}) {
  const controller = new AbortController();
  t.add_cleanup(() => controller.abort());
  const source = new callerWindow.ToolSource(
      win, {fromOrigins, signal: controller.signal});
  while (true) {
    const tool = source.tools.find(tool => tool.name === name);
    if (tool) {
      return tool;
    }
    await new Promise(resolve => {
      source.addEventListener('change', resolve, {once: true});
    });
  }
}

// Registers a tool that runs `execute`, and resolves with its `Tool`.
async function addTool(t, execute, options = {}) {
  return findTool(t, await registerTool(t, execute, options), options);
}

// Returns a callback for a tool that runs until the test settles it, with
// promises for what happens to its first call.
function pendingCallback() {
  const started = Promise.withResolvers();
  const cancelled = Promise.withResolvers();
  const result = Promise.withResolvers();
  return {
    execute(input, {signal}) {
      signal.addEventListener('abort', () => cancelled.resolve());
      started.resolve();
      return result.promise;
    },
    started: started.promise,
    cancelled: cancelled.promise,
    fulfil: result.resolve,
    reject: result.reject,
  };
}

// Collects the "tool-call" entries of the document of `win`.
class EntryRecorder {
  constructor(t, win = window) {
    this.test = t;
    this.win = win;
    this.entries = [];
    this.waiters = [];
    this.observer = new win.PerformanceObserver(list => {
      this.entries.push(...list.getEntries());
      for (const resolve of this.waiters.splice(0)) {
        resolve();
      }
    });
    this.observer.observe({type: 'tool-call'});
    t.add_cleanup(() => this.observer.disconnect());
  }

  // Resolves with the entries of all calls that have ended. Entries are queued
  // in the order in which calls end. So this calls one more tool in the same
  // document, waits for its entry and leaves that one out.
  async all() {
    const last = await addTool(this.test, () => {}, {win: this.win});
    await last.execute();
    const isLast = entry => entry.name === last.name;
    while (!this.entries.some(isLast)) {
      await new Promise(resolve => this.waiters.push(resolve));
    }
    return this.entries.splice(0).filter(entry => !isLast(entry));
  }

  // Resolves with the only entry, and fails if there are none or more.
  async only() {
    const entries = await this.all();
    assert_equals(entries.length, 1, 'number of entries');
    return entries[0];
  }
}

// Adds a frame on `origin` that calls this document's tools when told to.
async function addFrame(t, origin = self.origin) {
  const iframe = document.createElement('iframe');
  iframe.src = `${origin}/agent-interaction-measurement/resources/` +
      `tool-frame.html`;
  t.add_cleanup(() => iframe.remove());
  await new Promise(resolve => {
    iframe.onload = resolve;
    document.body.append(iframe);
  });
  return iframe;
}

// Sends a command to a test frame and resolves with the result, or rejects with
// the frame's error. See tool-frame.html for the commands.
function sendCommand(iframe, action, options = {}) {
  const {port1, port2} = new MessageChannel();
  iframe.contentWindow.postMessage({...options, action}, '*', [port2]);
  return new Promise((resolve, reject) => {
    port1.onmessage = ({data}) => {
      if ('error' in data) {
        reject(new DOMException(data.error.message, data.error.name));
      } else {
        resolve(data.result);
      }
    };
  });
}

// Keeps the main thread busy, and returns the time at the end.
function blockMainThread(milliseconds) {
  const end = performance.now() + milliseconds;
  while (performance.now() < end) {}
  return performance.now();
}

// Returns when the call that `entry` describes ended.
function endOf(entry) {
  return entry.startTime + entry.duration;
}

// Asserts that `earlier` isn't later than `later`. Adding `duration` to
// `startTime` gives a rounding error. It is much smaller than a microsecond,
// and every clock here is much coarser than that.
function assert_not_after(earlier, later, description) {
  assert_less_than_equal(earlier, later + 0.001, description);
}
