"""Replay saved MCP calls offline, requiring identical responses before rescoring.

No model calls are made. Original artifacts, usage, cost and timing stay untouched.
Usage: python scripts/benchmark-sales/rescore.py /path/to/run-directory
"""
import argparse, json, pathlib
from preflight import Worker, fingerprint

def rescore(directory):
    results=[]
    manifest=json.loads((directory/'manifest.json').read_text())
    expected={(task,arch) for task in manifest['tasks'] for arch in manifest['architectures']}
    paths=sorted(directory.glob('task-*-V*.json'))
    for path in paths:
        original=json.loads(path.read_text())
        w=Worker(original['architecture'],original['task']);count=0;nested_count=0
        try:
            for event in original['events']:
                if event['type']!='tool':continue
                actual=w.request(command='call',name=event['name'],arguments=event['arguments'])
                if actual['result']!=event['result']['result']:
                    raise RuntimeError(f'Replay response mismatch: {path.name}, tool {count+1} {event["name"]}. Refusing to rescore altered evidence.')
                if original['architecture'] in ['V3','V3.1','V3.2']:
                    def nested_evidence(response):
                        return [{k:entry[k] for k in ['name','arguments','result']} for entry in response.get('nested_calls',[])]
                    if nested_evidence(actual)!=nested_evidence(event['result']):
                        raise RuntimeError(f'Nested operation replay mismatch: {path.name}, tool {count+1}')
                    nested_count+=len(actual.get('nested_calls',[]))
                count+=1
            audited=w.request(command='score',final=original['final'])
            result={k:v for k,v in original.items() if k not in ['events','final']}
            result.update({'original_score':original['score'],'score':{k:v for k,v in audited.items() if k!='calls'},'audit_source_fingerprint':fingerprint(),'replayed_tool_responses_verified':count,'artifact':str(path)})
            if original['architecture'] in ['V3','V3.1','V3.2']:result['replayed_underlying_operations_verified']=nested_count
            results.append(result)
            print(json.dumps({'task':original['task'],'architecture':original['architecture'],'replay_verified':count,'completed':audited['completed'],'checks':audited['checks']}),flush=True)
        finally:w.close()
    if len(results)!=len(expected) or {(r['task'],r['architecture']) for r in results}!=expected:
        raise RuntimeError('Expected the complete task/architecture matrix specified by manifest.json')
    (directory/'summary-audited.json').write_text(json.dumps({'results':results,'audit':'Every saved tool response reproduced exactly; unchanged model outputs rescored with the current fixture rubric. No additional inference calls or cherry-picked runs.','audit_source_fingerprint':fingerprint()},indent=2)+'\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('directory',type=pathlib.Path)
    rescore(parser.parse_args().directory.resolve())
