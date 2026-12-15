"""Workstation adapter for the unmodified WikiSkill feedback-first product."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP / "vendor/wikiskill/src"))
from wikiskill import feedback_loop as loop, product

def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()

def current_feedback(study,state):
    items=product.read(study.parent/('.'+study.name+'.feedback-init.json'))['feedback']
    keys={(x.get('source'),x['text']) for x in items}
    return [x for x in state['feedback'] if (x.get('source'),x['text']) in keys]

def view(study):
    state = loop.work(study)
    result = {"phase": state["phase"], "batch": study.name, "feedbackCount": len(current_feedback(study,state))}
    if state["phase"] in ("maintainer", "proposer"):
        req = product.next_work(study)["requests"][0]
        result.update(request=req["id"], instruction=req["instruction"])
    if state["history"]:
        result["verdict"] = state["history"][-1]["verdict"]
    return result

def run(a):
    root = Path(a["root"])
    private = root / "项目" / a["project"]
    studies = private / "研究"
    action = a["action"]
    if action == "start":
        rows = a["feedback"]
        if not rows:
            raise ValueError("本批没有原始反馈")
        identity = [a["skill"], a["scope"], a["subject"], rows, a.get("retryOf")]
        legacy_key = product.digest(identity)
        # Existing private journals keep their IDs. New publications must distinguish
        # identical feedback collected independently by two projects.
        key = legacy_key if (studies / (legacy_key + ".json")).exists() else product.digest([a["project"], *identity])
        study = studies / key
        meta_path = study.parent / (key + ".json")
        with product.locked(studies):
            if not meta_path.exists():
                base = Path(a["base"])
                meta = dict(skill=a["skill"], scope=a["scope"], base=product.file_hash(base),
                            subject=a["subject"], count=len(rows), project=a["project"])
                # Inherit the same project's retained Wiki when developing the same skill.
                decisions=sorted(studies.glob('*.decision.json'),key=lambda p:p.stat().st_mtime_ns,reverse=True)
                for receipt in decisions:
                    prior=studies/receipt.name.split('.')[0]
                    previous_meta=product.read(studies/(prior.name+'.json'))
                    if previous_meta['scope']==a['scope'] and previous_meta['skill']==a['skill'] and loop.work(prior)['history'][-1]['accepted']:
                        meta['previous']=prior.name
                        break
                snapshot = studies / (key + ".md")
                snapshot.write_bytes(base.read_bytes())
                product.write(meta_path, meta, immutable=True)
            meta = product.read(meta_path)
            loop.begin(study, feedback=rows, skill=studies / (key + ".md"), previous=studies/meta["previous"] if meta.get("previous") else None, runtime=None)
        return dict(view(study), skill=meta["skill"], scope=meta["scope"])
    study = studies / a["batch"]
    meta = product.read(studies / (a["batch"] + ".json"))
    if action == "read":
        res = view(study)
        state = loop.work(study)
        which = a.get("part", "status")
        if which == "feedback":
            offset, limit = a.get("offset", 0), a.get("limit", 8)
            items = current_feedback(study,state)
            res["items"] = items[offset:offset+limit]
            res["nextOffset"] = offset+limit if offset+limit < len(items) else None
        elif which == "patterns":
            res["patterns"] = state["patterns"]
        elif which == "candidate":
            import difflib
            candidate = state["candidate"] or ({"skill":state["history"][-1]["candidate_skill"]} if state["history"] else {})
            if candidate.get("skill"):
                old = (studies / (study.name+".md")).read_text(encoding="utf-8")
                new = (study / candidate["skill"]["file"]).read_text(encoding="utf-8")
                res["markdown"] = new
                res["diff"] = "".join(difflib.unified_diff(old.splitlines(True),new.splitlines(True),fromfile="原技能",tofile="候选技能"))
        return res
    if action in ("learn","propose"):
        with tempfile.TemporaryDirectory(dir=study) as tmp:
            if action == "learn":
                f=Path(tmp)/"patterns.json"
                product.write(f, {"patterns":a["patterns"]})
                product.learn(study,a["request"],f)
            else:
                f=None
                if a.get("markdown"):
                    f=Path(tmp)/"SKILL.md"
                    f.write_bytes(a["markdown"].encode("utf-8"))
                product.propose(study,a["request"],f,note=a.get("reason",""),no_action=f is None)
        return view(study)
    if action != "finish":
        raise ValueError("未知升级操作")
    dest = root / "采用版本" / meta["scope"] / meta["skill"]
    with product.locked(dest):
        head_path = dest / "current.json"
        head = product.read(head_path) if head_path.exists() else None
        request = {"pairs":a["pairs"],"reason":a["reason"]}
        receipt = studies / (study.name + ".decision.json")
        if receipt.exists() and product.read(receipt)!=request:
            raise ValueError("本轮已记录不同的讨论结果")
        if not receipt.exists() and not (head and head.get("study")==study.name) and (head["sha256"] if head else product.file_hash(Path(a["factory"]))) != meta["base"]:
            raise ValueError("共用技能已更新。请以上一批编号 retryOf 在新版本上重新讨论。")
        for pair in request["pairs"]:
            if not all(isinstance(pair.get(k),str) and pair[k].strip() for k in ("case_id","before","after")):
                raise ValueError("每个对照需要真实案例编号及采用前后的实际输出")
        state = loop.work(study)
        if state["phase"] != "complete":
            loop.finish(study, pairs=request["pairs"], reason=request["reason"])
            state = loop.work(study)
        last = state["history"][-1]
        if last["pairs"]!=request["pairs"] or last["reason"]!=request["reason"]:
            raise ValueError("本轮已完成，原讨论结果与本次提交不同")
        if last["accepted"] and not receipt.exists():
            artifact = study / state["current_skill"]["file"]
            sha = product.file_hash(artifact)
            if head and head.get("study")==study.name:
                pass
            elif (head["sha256"] if head else product.file_hash(Path(a["factory"]))) != meta["base"]:
                raise ValueError("技能基线已更新，保留本轮结果并在新基线上重开")
            else:
                target = dest / (sha + ".md")
                target.write_bytes(artifact.read_bytes())
                product.write(head_path,dict(sha256=sha,version=(head or {}).get("version",0)+1,study=study.name))
        product.write(receipt,request,immutable=True)
    return dict(view(study),skill=meta["skill"],scope=meta["scope"],accepted=last["accepted"])

if __name__ == "__main__":
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        print(json.dumps(run(json.load(sys.stdin)),ensure_ascii=False))
    except (OSError, ValueError, KeyError, RuntimeError) as e:
        print(json.dumps({"error":str(e)},ensure_ascii=False))
        sys.exit(1)
