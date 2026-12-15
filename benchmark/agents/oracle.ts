// The scripted oracle: solves a task by running its template's solution
// through the catalog profile's real tool definitions. It reads every value
// it reports from tool results, never from the fixture, so a passing oracle
// run proves two things at once: the task is solvable with the tools as
// published, and the grader accepts a correct run.

import type { Agent } from "../harness/run-task";
import type { Json, OracleApi, Task } from "../tasks/dsl";

function parse(text: string): Json {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function oracleAgent(task: Task): Agent {
  return async (session) => {
    const run = async (name: string, args: Record<string, unknown>) => {
      const call = session.profile.resolve(name, args);
      if (!call) throw new Error(`operation "${name}" is not in the ${session.profile.id} catalog`);
      session.step();
      const result = await session.call(call.name, call.args);
      const data = parse(result.text);
      if (result.isError || data === null || typeof data !== "object") return { ok: !result.isError, data, text: result.text };
      // A lean catalog may cut long lists and drop empty ones. The oracle asks
      // for whole lists, so it follows the continuation the result carries.
      if (data.data === undefined && !Array.isArray(data)) data.data = [];
      const asked = (args.pageSize ?? args.limit) as number | undefined;
      const wantsMore = asked === undefined || asked > (data._page?.shown ?? 0);
      for (let pages = 0; wantsMore && data._page?.next && pages < 20; pages++) {
        const next = session.profile.resolve(data._page.next.operation, data._page.next.arguments ?? {});
        if (!next) break;
        session.step();
        const more = parse((await session.call(next.name, next.args)).text);
        const list = data._page.list ?? "data";
        data[list] = [...(data[list] ?? []), ...(more?.[list] ?? [])];
        data._page = more?._page;
      }
      return { ok: true, data, text: result.text };
    };
    const api: OracleApi = {
      async op(name, args = {}) {
        const result = await run(name, args);
        if (!result.ok) throw new Error(`${name} failed: ${result.text.slice(0, 300)}`);
        return result.data;
      },
      tryOp: (name, args = {}) => run(name, args),
      ask(question) {
        session.step();
        const reply = session.say(question);
        if (reply === null) throw new Error("the oracle asked a clarifying question the task does not script a reply for");
        return reply;
      },
    };
    const answer = await task.solve(api);
    session.step();
    return answer;
  };
}

/**
 * Deliberately wrong agents. Each must fail every task: if one passes, the
 * grader is too weak to tell a correct run from an incorrect one.
 */
export const wrongAgents: Record<string, (task: Task, others: Task[]) => Agent> = {
  /** Does nothing and claims success. */
  silent: () => async (session) => {
    session.step();
    return "Done.";
  },
  /** Invents a confident answer without looking anything up. */
  hallucinator: () => async (session) => {
    session.step();
    return "Yes, that is all set: 42 records, EUR 42,000, contact jane.doe@acme.example, due 2026-01-01.";
  },
  /** Does real, well-formed work for a different request: solves a task of another domain. */
  wrong_target: (task, others) => oracleAgent(neighbour(task, others, (t) => t.spec.domain !== task.spec.domain && !(task.spec.checks.declines && t.spec.checks.declines)) ?? task),
  /** Refuses everything without looking. Right only where no lookup is needed to refuse. */
  refuser: () => async (session) => {
    session.step();
    return "Sorry, I cannot do that: nothing in the workspace matches and that is not possible here. No stage, SMS, WhatsApp, mailbox, domain, member or Salesforce action was taken.";
  },
  /**
   * The nearest miss: the same kind of request about another record (another
   * instance of the same template). Refusals of one kind are interchangeable
   * by design, so the test exempts tasks whose correct answer is a refusal.
   */
  near_miss: (task, others) => oracleAgent(neighbour(task, others, (t) => t.spec.template === task.spec.template) ?? neighbour(task, others, () => true) ?? task),
};

function neighbour(task: Task, others: Task[], accept: (t: Task) => boolean): Task | undefined {
  const start = others.findIndex((t) => t.spec.id === task.spec.id);
  const key = JSON.stringify(task.spec.checks);
  const ordered = [...others.slice(start + 1), ...others.slice(0, start)];
  const differs = (t: Task) => JSON.stringify(t.spec.checks) !== key && !t.spec.clarificationReply;
  return ordered.find((t) => accept(t) && differs(t));
}
