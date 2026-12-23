"""
AI Interview Answer Evaluation & Scoring Engine + Interview Report Generator (Milestone 3).
Combines:
  1. Guarded LLM rubric grading (Azure OpenAI primary -> Google Gemini fallback via `invoke_llm_json`)
  2. Local semantic similarity (`all-MiniLM-L6-v2`) + expected concept coverage + STAR depth scoring
  3. Aggregated multi-dimensional Interview Report compilation
"""

import re
from typing import Any, Dict, List, Optional

from app.services.llm_matcher import invoke_llm_json
from app.services.vector_store import vector_store

EVAL_SYSTEM_PROMPT = """You are an expert Technical Interview Evaluator.
Grade the candidate's interview answer objectively on a 0-100 scale across three rubric dimensions.
Return ONLY valid JSON matching this schema:
{
  "technical_accuracy": <float 0-100>,
  "clarity_score": <float 0-100>,
  "depth_score": <float 0-100>,
  "feedback": "<concise 2-3 sentence constructive critique referencing specific technical points covered or missing>",
  "missed_concepts": ["<missing expected topic>"],
  "follow_up_question": "<one concise targeted follow-up probe or empty string>"
}"""

DEPTH_CUES = (
    "because", "trade-off", "tradeoff", "latency", "throughput", "scale", "index",
    "cache", "async", "metric", "p95", "monitor", "test", "rollback", "architecture",
    "constraint", "benchmark", "production", "root cause", "bottleneck", "resolved",
)


def _clamp_score(val: float, low: float = 0.0, high: float = 100.0) -> float:
    return round(max(min(float(val), high), low), 1)


def _evaluate_locally(
    question_text: str,
    candidate_answer: str,
    expected_topics: List[str],
    difficulty_level: str,
) -> Dict[str, Any]:
    """Deterministic semantic + topic coverage + STAR depth evaluation fallback."""
    ans_clean = (candidate_answer or "").strip()
    words = re.findall(r"\b\w+\b", ans_clean)
    word_count = len(words)

    if word_count < 8:
        return {
            "technical_accuracy": 22.0,
            "clarity_score": 28.0,
            "depth_score": 18.0,
            "score": 22.5,
            "feedback": (
                "Your answer is too brief to demonstrate technical competency. Aim for 3-5 structured sentences "
                "covering concrete tools, architectural choices, and measurable results."
            ),
            "missed_concepts": expected_topics[:4],
            "follow_up_question": (
                f"Could you expand with a concrete example covering {expected_topics[0]}?"
                if expected_topics
                else "Could you walk through a concrete project example illustrating your approach?"
            ),
            "scoring_engine": "semantic_rubric+minilm",
        }

    ans_lower = ans_clean.lower()
    topics = [t.strip() for t in (expected_topics or []) if str(t).strip()]
    covered = []
    missed = []
    for topic in topics:
        tokens = [tok for tok in re.split(r"[\s/,_-]+", topic.lower()) if len(tok) > 2]
        hit = topic.lower() in ans_lower or (tokens and any(tok in ans_lower for tok in tokens))
        if hit:
            covered.append(topic)
        else:
            missed.append(topic)

    topic_ratio = (len(covered) / len(topics)) if topics else 0.55

    # Semantic similarity using loaded MiniLM vector embeddings
    ref_text = f"{question_text} Key concepts: {', '.join(topics)}"
    semantic_sim = vector_store.compute_cosine(ref_text, ans_clean) * 100.0
    semantic_norm = _clamp_score(min(semantic_sim * 1.35, 100.0), 20.0, 98.0)

    # Length & clarity cues
    sentences = [s.strip() for s in re.split(r"[.!?]+", ans_clean) if len(s.strip()) > 4]
    length_score = min(word_count / 75.0, 1.0) * 65.0 + (25.0 if len(sentences) >= 2 else 10.0)
    clarity_score = _clamp_score(0.55 * length_score + 0.45 * semantic_norm, 35.0, 96.0)

    # Depth / concrete metrics / engineering reasoning cues
    cue_hits = sum(1 for cue in DEPTH_CUES if cue in ans_lower)
    has_numbers = bool(re.search(r"\b\d+(?:\.\d+)?%?\b", ans_clean))
    diff_expectation = {"Basic": 2, "Intermediate": 3, "Advanced": 4}.get(difficulty_level, 3)
    depth_raw = min((cue_hits + (1.5 if has_numbers else 0.0)) / max(diff_expectation, 1), 1.0) * 75.0 + 20.0
    depth_score = _clamp_score(0.6 * depth_raw + 0.4 * (topic_ratio * 100.0), 30.0, 96.0)

    tech_accuracy = _clamp_score((topic_ratio * 100.0) * 0.55 + semantic_norm * 0.45, 28.0, 97.0)
    composite = _clamp_score(tech_accuracy * 0.48 + depth_score * 0.30 + clarity_score * 0.22, 20.0, 97.5)

    strengths_note = (
        f"Covered key concepts ({', '.join(covered[:3])})."
        if covered
        else "Provided a coherent response addressing the prompt."
    )
    gap_note = (
        f" Consider explicitly addressing {', '.join(missed[:2])} to strengthen {difficulty_level.lower()}-level depth."
        if missed
        else " Strong alignment across all expected technical dimensions."
    )
    follow_up = (
        f"Can you elaborate specifically on how you would handle {missed[0]} in production?"
        if missed
        else f"What measurable trade-off or failure scenario would you test first for {topics[0] if topics else 'this design'}?"
    )

    return {
        "technical_accuracy": tech_accuracy,
        "clarity_score": clarity_score,
        "depth_score": depth_score,
        "score": composite,
        "feedback": f"{strengths_note}{gap_note}",
        "missed_concepts": missed[:5],
        "follow_up_question": follow_up,
        "scoring_engine": "semantic_rubric+minilm",
    }


def evaluate_candidate_answer(
    question_text: str,
    candidate_answer: str,
    category: str = "Technical",
    difficulty_level: str = "Intermediate",
    expected_topics: Optional[List[str]] = None,
    job_title: str = "",
    use_llm: bool = True,
) -> Dict[str, Any]:
    """
    Evaluate a candidate's interview answer using hybrid LLM rubric + local semantic baseline.
    """
    topics = list(expected_topics or [])
    local_res = _evaluate_locally(question_text, candidate_answer, topics, difficulty_level)

    if not use_llm or len(re.findall(r"\b\w+\b", candidate_answer or "")) < 6:
        return local_res

    user_prompt = (
        f"Target Role: {job_title or 'Technical Role'}\n"
        f"Question Category: {category} | Difficulty: {difficulty_level}\n"
        f"Interview Question: {question_text}\n"
        f"Expected Key Concepts: {', '.join(topics) or 'Core role competence'}\n"
        f"Candidate Answer: {candidate_answer.strip()[:2500]}\n"
        "Grade accurately and return JSON."
    )

    llm_out = invoke_llm_json(EVAL_SYSTEM_PROMPT, user_prompt)
    if not llm_out:
        return local_res

    payload, provider = llm_out
    try:
        llm_tech = _clamp_score(float(payload.get("technical_accuracy", local_res["technical_accuracy"])))
        llm_clar = _clamp_score(float(payload.get("clarity_score", local_res["clarity_score"])))
        llm_depth = _clamp_score(float(payload.get("depth_score", local_res["depth_score"])))
    except (TypeError, ValueError):
        return local_res

    # Blend LLM judgment (80%) with deterministic semantic/concept baseline (20%)
    tech = _clamp_score(llm_tech * 0.80 + local_res["technical_accuracy"] * 0.20)
    clar = _clamp_score(llm_clar * 0.80 + local_res["clarity_score"] * 0.20)
    depth = _clamp_score(llm_depth * 0.80 + local_res["depth_score"] * 0.20)
    overall = _clamp_score(tech * 0.48 + depth * 0.30 + clar * 0.22)

    missed = payload.get("missed_concepts")
    if not isinstance(missed, list):
        missed = local_res["missed_concepts"]
    missed_clean = [str(m).strip() for m in missed if str(m).strip()][:5]

    feedback = str(payload.get("feedback") or "").strip() or local_res["feedback"]
    follow_up = str(payload.get("follow_up_question") or "").strip() or local_res["follow_up_question"]

    return {
        "technical_accuracy": tech,
        "clarity_score": clar,
        "depth_score": depth,
        "score": overall,
        "feedback": feedback,
        "missed_concepts": missed_clean,
        "follow_up_question": follow_up,
        "scoring_engine": f"{provider}+semantic_rubric",
    }


def compile_interview_report(turns: List[Any], job_title: str, candidate_name: str, difficulty: str) -> Dict[str, Any]:
    """
    Aggregate evaluated InterviewTurn records into a structured Interview Report
    with dimension breakdown, readiness tier, hiring recommendation, strengths, and gaps.
    """
    answered = [t for t in turns if (t.candidate_answer or "").strip()]
    if not answered:
        return {
            "overall_score": 0.0,
            "technical_score": 0.0,
            "communication_score": 0.0,
            "problem_solving_score": 0.0,
            "readiness_level": "Needs Preparation",
            "hiring_recommendation": "Incomplete Interview",
            "report_summary": "No answers were submitted during this interview simulation.",
            "strengths": [],
            "improvement_areas": ["Complete the simulation questions to receive an evaluated readiness report."],
            "scoring_engine": "semantic_rubric+minilm",
        }

    overall_score = round(sum(float(t.score or 0.0) for t in answered) / len(answered), 1)
    technical_score = round(sum(float(t.technical_accuracy or t.score or 0.0) for t in answered) / len(answered), 1)
    communication_score = round(sum(float(t.clarity_score or t.score or 0.0) for t in answered) / len(answered), 1)
    problem_solving_score = round(sum(float(t.depth_score or t.score or 0.0) for t in answered) / len(answered), 1)

    if overall_score >= 78.0:
        readiness = "Interview Ready"
        recommendation = "Recommended for Next Round"
    elif overall_score >= 55.0:
        readiness = "Promising"
        recommendation = "Conditional - Technical Follow-up"
    else:
        readiness = "Needs Preparation"
        recommendation = "Additional Preparation Needed"

    strengths: List[str] = []
    if technical_score >= 75.0:
        strengths.append(f"Strong technical accuracy across {job_title} core concepts ({technical_score}%).")
    if communication_score >= 75.0:
        strengths.append(f"Clear and structured communication style ({communication_score}%).")
    if problem_solving_score >= 75.0:
        strengths.append(f"Solid architectural depth and practical reasoning ({problem_solving_score}%).")

    best_turn = max(answered, key=lambda t: float(t.score or 0.0))
    if not strengths:
        strengths.append(
            f"Best response in {best_turn.category} ({best_turn.difficulty_level}) scoring {best_turn.score}/100."
        )

    improvement_areas: List[str] = []
    missed_pool: List[str] = []
    import json
    for t in answered:
        if t.missed_concepts:
            try:
                parsed = json.loads(t.missed_concepts) if isinstance(t.missed_concepts, str) else t.missed_concepts
                for m in parsed:
                    if m not in missed_pool:
                        missed_pool.append(m)
            except Exception:
                pass
    if missed_pool:
        improvement_areas.append(f"Reinforce key topics: {', '.join(missed_pool[:4])}.")
    if problem_solving_score < 70.0:
        improvement_areas.append("Include concrete production metrics, scale constraints, and trade-offs (STAR depth).")
    if technical_score < 70.0:
        improvement_areas.append(f"Deepen hands-on {job_title} implementation examples.")
    if not improvement_areas:
        improvement_areas.append("Maintain strong precision across advanced system-design trade-off probes.")

    engines = [t.scoring_engine for t in answered if t.scoring_engine]
    primary_engine = engines[0] if engines else "semantic_rubric+minilm"

    summary = (
        f"{candidate_name} completed {len(answered)}/{len(turns)} {difficulty}-difficulty interview questions for "
        f"{job_title}, achieving an overall interview score of {overall_score}/100 ({readiness}). "
        f"Technical: {technical_score}% | Communication: {communication_score}% | Problem Solving: {problem_solving_score}%."
    )

    return {
        "overall_score": overall_score,
        "technical_score": technical_score,
        "communication_score": communication_score,
        "problem_solving_score": problem_solving_score,
        "readiness_level": readiness,
        "hiring_recommendation": recommendation,
        "report_summary": summary,
        "strengths": strengths,
        "improvement_areas": improvement_areas,
        "scoring_engine": primary_engine,
    }


# =========================================================================
# MODE 2: MCQ EVALUATOR
# =========================================================================

def evaluate_mcq_answer(
    selected_option: str,
    options: List[Dict[str, Any]],
    correct_option: str,
    explanation: str = "",
    expected_topics: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Deterministic instant evaluation for Multiple Choice Questions."""
    chosen = (selected_option or "").strip().upper()[:1]
    correct = (correct_option or "A").strip().upper()[:1]
    is_correct = chosen == correct

    correct_text = ""
    for opt in (options or []):
        if str(opt.get("id", "")).strip().upper() == correct:
            correct_text = str(opt.get("text", "")).strip()
            break

    if is_correct:
        return {
            "technical_accuracy": 100.0,
            "clarity_score": 100.0,
            "depth_score": 95.0,
            "score": 98.5,
            "feedback": f"Correct ({correct})! {explanation}".strip(),
            "missed_concepts": [],
            "follow_up_question": "",
            "scoring_engine": "mcq_auto_grader",
        }

    return {
        "technical_accuracy": 0.0,
        "clarity_score": 50.0,
        "depth_score": 10.0,
        "score": 14.0,
        "feedback": (
            f"Incorrect (selected '{chosen or 'None'}', correct answer is '{correct}: {correct_text}'). {explanation}"
        ).strip(),
        "missed_concepts": list(expected_topics or [])[:4],
        "follow_up_question": "",
        "scoring_engine": "mcq_auto_grader",
    }


# =========================================================================
# MODE 3: SANDBOXED PYTHON CODING EXECUTOR & EVALUATOR
# =========================================================================

_ALLOWED_IMPORTS = {"math", "collections", "heapq", "itertools", "re", "functools", "bisect"}
_FORBIDDEN_CALLS = {"open", "eval", "exec", "compile", "__import__", "input", "breakpoint", "globals", "locals", "vars", "dir", "getattr", "setattr", "delattr"}


def _validate_python_ast(code: str) -> Optional[str]:
    """Static AST security check blocking unsafe filesystem/network/system imports & builtins."""
    import ast
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return f"SyntaxError on line {exc.lineno}: {exc.msg}"

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                mod = alias.name.split(".")[0]
                if mod not in _ALLOWED_IMPORTS:
                    return f"Security restriction: import '{mod}' is not allowed in the coding sandbox."
        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").split(".")[0]
            if mod not in _ALLOWED_IMPORTS:
                return f"Security restriction: import from '{mod}' is not allowed in the coding sandbox."
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in _FORBIDDEN_CALLS:
                return f"Security restriction: built-in '{node.func.id}()' is not permitted in the coding sandbox."
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            return f"Security restriction: dunder attribute access '{node.attr}' is not permitted."
    return None


def execute_python_coding_submission(
    code: str,
    test_spec: Dict[str, Any],
    only_samples: bool = False,
) -> Dict[str, Any]:
    """Safely run candidate Python code against test cases inside a timeout-bounded isolated subprocess."""
    import json
    import subprocess
    import sys

    src = (code or "").strip()
    if not src:
        return {
            "passed_count": 0,
            "total_count": 0,
            "results": [],
            "syntax_error": "No code submitted.",
            "security_error": None,
        }

    err_msg = _validate_python_ast(src)
    if err_msg:
        is_syntax = err_msg.startswith("SyntaxError")
        return {
            "passed_count": 0,
            "total_count": len(test_spec.get("test_cases") or []),
            "results": [],
            "syntax_error": err_msg if is_syntax else None,
            "security_error": None if is_syntax else err_msg,
        }

    cases = list(test_spec.get("test_cases") or [])
    if only_samples:
        cases = cases[:2]
    func_name = str(test_spec.get("function_name") or "").strip()

    harness = """
import json, sys, io, contextlib
payload = json.loads(sys.stdin.read())
code = payload["code"]
func_name = payload["func_name"]
cases = payload["cases"]
ns = {}
stdout_buf = io.StringIO()
results = []
try:
    with contextlib.redirect_stdout(stdout_buf):
        exec(compile(code, "<candidate_solution>", "exec"), ns, ns)
    fn = ns.get(func_name)
    if not callable(fn):
        print(json.dumps({"error": f"Function '{func_name}' is not defined."}))
        sys.exit(0)
    for idx, tc in enumerate(cases):
        args = tc.get("input_args", [])
        expected = tc.get("expected")
        try:
            case_buf = io.StringIO()
            with contextlib.redirect_stdout(case_buf):
                actual = fn(*args)
            if isinstance(expected, float) and isinstance(actual, (int, float)):
                passed = abs(float(actual) - float(expected)) <= 1e-3
            else:
                passed = actual == expected
            results.append({
                "case": idx + 1,
                "input": args,
                "expected": expected,
                "actual": actual,
                "passed": bool(passed),
                "stdout": case_buf.getvalue()[:200],
                "error": None,
            })
        except Exception as exc:
            results.append({
                "case": idx + 1,
                "input": args,
                "expected": expected,
                "actual": None,
                "passed": False,
                "stdout": "",
                "error": f"{type(exc).__name__}: {exc}",
            })
    print(json.dumps({"results": results}))
except Exception as exc:
    print(json.dumps({"error": f"{type(exc).__name__}: {exc}"}))
"""
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", harness],
            input=json.dumps({"code": src, "func_name": func_name, "cases": cases}),
            capture_output=True,
            text=True,
            timeout=3.5,
        )
        out_raw = (proc.stdout or "").strip()
        if not out_raw:
            return {
                "passed_count": 0,
                "total_count": len(cases),
                "results": [],
                "syntax_error": (proc.stderr or "Execution produced no output.")[:300],
                "security_error": None,
            }
        parsed = json.loads(out_raw)
        if parsed.get("error"):
            return {
                "passed_count": 0,
                "total_count": len(cases),
                "results": [],
                "syntax_error": parsed["error"],
                "security_error": None,
            }
        results = parsed.get("results") or []
        passed_cnt = sum(1 for r in results if r.get("passed"))
        return {
            "passed_count": passed_cnt,
            "total_count": len(cases),
            "results": results,
            "syntax_error": None,
            "security_error": None,
        }
    except subprocess.TimeoutExpired:
        return {
            "passed_count": 0,
            "total_count": len(cases),
            "results": [],
            "syntax_error": "Time Limit Exceeded (execution exceeded 3.5s).",
            "security_error": None,
        }
    except Exception as exc:
        return {
            "passed_count": 0,
            "total_count": len(cases),
            "results": [],
            "syntax_error": f"Sandbox execution failed: {exc}",
            "security_error": None,
        }


def evaluate_coding_answer(
    code: str,
    test_spec: Dict[str, Any],
    expected_topics: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Run candidate Python solution against test cases and return graded rubric scores + execution report."""
    exec_res = execute_python_coding_submission(code, test_spec, only_samples=False)
    total = exec_res["total_count"] or 1
    passed = exec_res["passed_count"]

    if exec_res.get("syntax_error") or exec_res.get("security_error"):
        err = exec_res.get("security_error") or exec_res.get("syntax_error")
        return {
            "technical_accuracy": 10.0,
            "clarity_score": 35.0,
            "depth_score": 15.0,
            "score": 17.0,
            "feedback": f"Code could not pass validation: {err}",
            "missed_concepts": list(expected_topics or [])[:3],
            "follow_up_question": "",
            "execution_result": exec_res,
            "scoring_engine": "python_sandbox_runner",
        }

    pass_ratio = passed / total
    tech = round(pass_ratio * 100.0, 1)
    # Check code clarity (non-empty lines & return statement present)
    code_lines = [ln for ln in (code or "").splitlines() if ln.strip() and not ln.strip().startswith("#")]
    clarity = 92.0 if (len(code_lines) >= 3 and "return " in code) else 65.0
    depth = round(max(pass_ratio * 95.0, 30.0), 1)
    composite = round(tech * 0.55 + depth * 0.30 + clarity * 0.15, 1)

    if passed == total:
        feedback = f"All {passed}/{total} test cases passed cleanly! Solid edge-case handling and implementation correctness."
        missed: List[str] = []
    else:
        failed_nums = [str(r["case"]) for r in exec_res["results"] if not r.get("passed")]
        feedback = f"Passed {passed}/{total} test cases (failed case(s): {', '.join(failed_nums)}). Review edge cases and return format."
        missed = list(expected_topics or [])[:2]

    return {
        "technical_accuracy": tech,
        "clarity_score": clarity,
        "depth_score": depth,
        "score": composite,
        "feedback": feedback,
        "missed_concepts": missed,
        "follow_up_question": "What is the time and space complexity (Big-O) of your solution?" if passed == total else "",
        "execution_result": exec_res,
        "scoring_engine": "python_sandbox_runner",
    }

