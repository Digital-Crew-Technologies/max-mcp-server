// Trusted IPC host. Generated code is parsed and executed ONLY by QuickJS WASM.
import { getQuickJS } from 'quickjs-emscripten';
let vm, started = false, nextId = 0, deadline, pending = new Map();
const send = value => process.send?.(value);
process.on('message', async message => {
  if (message.type === 'reply') {
    const deferred = pending.get(message.id); if (!deferred || !vm) return;
    pending.delete(message.id);
    const value = vm.newString(JSON.stringify(message.error ? {error: message.error} : {value: message.value ?? null}));
    deferred.resolve(value); value.dispose(); deferred.dispose();
    const jobs = vm.runtime.executePendingJobs();
    if (jobs.error) { send({type:'done',error: JSON.stringify(vm.dump(jobs.error))}); jobs.error.dispose(); }
    return;
  }
  if (message.type !== 'start' || started) return;
  started = true;
  try {
    deadline = Date.now() + message.timeoutMs;
    const QuickJS = await getQuickJS();
    const runtime = QuickJS.newRuntime();
    runtime.setMemoryLimit(message.memoryLimitBytes);
    runtime.setMaxStackSize(512 * 1024);
    runtime.setInterruptHandler(() => Date.now() >= deadline);
    // No module loader: import() cannot obtain host modules or files.
    vm = runtime.newContext();
    if (message.allowToolCalls !== false) {
    const bridge = vm.newFunction('__call', (op, args) => {
      const operation = vm.getString(op), parsed = JSON.parse(vm.getString(args));
      const deferred = vm.newPromise(), id = ++nextId;
      pending.set(id, deferred); send({type:'call',id,operation,args:parsed}); return deferred.handle;
    });
    vm.setProp(vm.global, '__call', bridge); bridge.dispose();
    }
    if (message.catalogueJson !== undefined) {
      const encoded = vm.newString(message.catalogueJson);
      vm.setProp(vm.global, '__catalogueJson', encoded); encoded.dispose();
    }
    const log = vm.newFunction('__log', value => { send({type:'log',text:vm.getString(value)}); });
    vm.setProp(vm.global, '__log', log); log.dispose();
    const bootstrap = vm.evalCode(`(() => {
      const call = globalThis.__call, log = globalThis.__log;
      delete globalThis.__call; delete globalThis.__log;
      if (typeof call === 'function') globalThis.tools = Object.freeze({call: async (operation, args = {}) => {
        if(typeof operation !== 'string' || args === null || typeof args !== 'object' || Array.isArray(args)) throw new Error('tools.call requires operation string and argument object');
        const reply = JSON.parse(await call(operation, JSON.stringify(args)));
        if(reply.error) throw new Error(reply.error); return reply.value;
      }});
      if (typeof globalThis.__catalogueJson === 'string') {
        const catalogue = JSON.parse(globalThis.__catalogueJson);
        delete globalThis.__catalogueJson;
        const freeze = value => { if (value && typeof value === 'object') { for (const item of Object.values(value)) freeze(item); Object.freeze(value); } return value; };
        Object.defineProperty(globalThis, 'catalogue', {value: freeze(catalogue), writable: false, configurable: false, enumerable: true});
      }
      globalThis.print = (...values) => log(values.map(v => typeof v === 'string' ? v : JSON.stringify(v)).join(' '));
      globalThis.console = Object.freeze({log: globalThis.print});
    })()`);
    vm.unwrapResult(bootstrap).dispose();
    const evaluated = vm.evalCode(`(async () => {\n${message.code}\n})().then(value => JSON.stringify(value === undefined ? null : value))`, 'generated.js');
    const promise = vm.unwrapResult(evaluated);
    const settled = vm.resolvePromise(promise);
    const jobs = runtime.executePendingJobs(); if(jobs.error)throw new Error(JSON.stringify(vm.dump(jobs.error)));
    const result = await settled;
    const handle = vm.unwrapResult(result);
    const text = vm.getString(handle);
    if (pending.size) send({type:'done',error:'Unawaited tool calls remain; await every tools.call'});
    else if (Buffer.byteLength(text) > message.maxOutputBytes) send({type:'done',error:'Sandbox output limit exceeded'});
    else send({type:'done',result:JSON.parse(text)});
    handle.dispose(); promise.dispose();
  } catch (error) { send({type:'done',error:error instanceof Error ? error.message : String(error)}); }
});
