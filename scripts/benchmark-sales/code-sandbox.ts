import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export interface SandboxOptions {
  invoke: (operation: string, args: Record<string, unknown>) => Promise<unknown>;
  catalogue?: unknown[];
  allowToolCalls?: boolean;
  timeoutMs?: number;
  maxToolCalls?: number;
  maxOutputBytes?: number;
  memoryLimitBytes?: number;
}
export interface SandboxResult { result?: unknown; logs: string[]; error?: string; toolCalls: number }

/** User JavaScript runs only inside QuickJS WASM, never in Node or node:vm.
 * The child contains no credentials and the guest has exactly one RPC capability.
 * An already-started broker call is drained before return; queued calls are dropped.
 */
export async function executeSandbox(code: string, options: SandboxOptions): Promise<SandboxResult> {
  for (const [key, value] of Object.entries(options)) {
    if (!['invoke', 'catalogue', 'allowToolCalls'].includes(key) && value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return {logs: [], error: `Invalid sandbox limit: ${key}`, toolCalls: 0};
  }
  if (options.allowToolCalls !== undefined && typeof options.allowToolCalls !== 'boolean') return {logs: [], error: 'Invalid allowToolCalls option', toolCalls: 0};
  if (options.catalogue !== undefined && !Array.isArray(options.catalogue)) return {logs: [], error: 'Catalogue must be a JSON array', toolCalls: 0};
  let catalogueJson: string | undefined;
  try {
    catalogueJson = options.catalogue === undefined ? undefined : JSON.stringify(options.catalogue);
    if (catalogueJson && Buffer.byteLength(catalogueJson) > 4_194_304) return {logs: [], error: 'Catalogue exceeds 4 MiB limit', toolCalls: 0};
  } catch { return {logs: [], error: 'Catalogue must be JSON serializable', toolCalls: 0}; }
  const allowToolCalls = options.allowToolCalls !== false;
  const timeoutMs = Math.min(options.timeoutMs ?? 30_000, 120_000);
  const maxToolCalls = Math.min(options.maxToolCalls ?? 100, 100);
  const maxOutputBytes = Math.min(options.maxOutputBytes ?? 1_048_576, 4_194_304);
  const memoryLimitBytes = Math.min(options.memoryLimitBytes ?? 32 * 1024 * 1024, 64 * 1024 * 1024);
  if (typeof code !== 'string' || Buffer.byteLength(code) > 131_072) return {logs: [], error: 'Code exceeds 128 KiB limit', toolCalls: 0};
  const child = fork(fileURLToPath(new URL('./code-sandbox-runner.mjs', import.meta.url)), [], {
    execArgv: ['--max-old-space-size=128'], env: { NODE_ENV: 'test' }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], serialization: 'json',
  });
  let closed = false, calls = 0, bytes = 0;
  let queue: Promise<void> = Promise.resolve();
  const logs: string[] = [];
  return new Promise(resolve => {
    const finish = (payload: Partial<SandboxResult>) => {
      if (closed) return;
      closed = true; clearTimeout(timer); child.kill('SIGKILL');
      // Never allow later queued callbacks to execute after the sandbox ends.
      void queue.finally(() => resolve({...payload, logs, toolCalls: calls}));
    };
    const timer = setTimeout(() => finish({error: 'Sandbox wall-time limit exceeded'}), timeoutMs);
    const account = (value: unknown) => {
      bytes += Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value));
      if (bytes > maxOutputBytes) { finish({error: 'Sandbox output limit exceeded'}); return false; }
      return true;
    };
    child.stdout?.on('data', () => finish({error: 'Unexpected sandbox stdout'}));
    child.stderr?.on('data', () => finish({error: 'Sandbox runtime failure'}));
    child.on('error', e => finish({error: e.message}));
    child.on('exit', (exitCode) => { if (!closed) finish({error: `Sandbox exited before completion (${exitCode})`}); });
    child.on('message', (message: any) => {
      if (closed || !account(message)) return;
      if (message.type === 'log') { logs.push(String(message.text)); return; }
      if (message.type === 'done') { finish(message.error ? {error: String(message.error)} : {result: message.result}); return; }
      if (message.type !== 'call' || typeof message.id !== 'number' || typeof message.operation !== 'string' || !message.args || typeof message.args !== 'object' || Array.isArray(message.args)) { finish({error: 'Invalid sandbox RPC'}); return; }
      if (!allowToolCalls) { finish({error: 'Tool calls are disabled in catalogue search'}); return; }
      if (++calls > maxToolCalls) { finish({error: 'Sandbox tool-call limit exceeded'}); return; }
      queue = queue.then(async () => {
        if (closed) return;
        let reply;
        try { reply = {type: 'reply', id: message.id, value: await options.invoke(message.operation, message.args)}; }
        catch (error) { reply = {type: 'reply', id: message.id, error: error instanceof Error ? error.message : String(error)}; }
        if (!closed && account(reply)) child.send(reply, error => {if(error)finish({error:'Sandbox IPC failed'});});
      });
    });
    child.send({type: 'start', code, timeoutMs, memoryLimitBytes, maxOutputBytes, catalogueJson, allowToolCalls}, error => { if(error)finish({error: error.message}); });
  });
}
