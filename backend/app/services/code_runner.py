"""
Multi-Language Coding Sandbox Executor (Python, C, C++, Java).
Provides:
  - Unified entry point `execute_coding_submission(code, test_spec, language="python", only_samples=False)`
  - Static security validation per language blocking dangerous imports/APIs/syscalls
  - Isolated temporary-directory compilation & timeout-bounded execution
  - Separate `solution.c` / `solution.cpp` / `Solution.java` files so compiler line numbers match the editor
  - Automatic typed harness generation for all built-in challenges AND generic custom primitive/array challenges
  - Clean fallback diagnostics when a local compiler is unavailable or hits OS restrictions
"""

import ast
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any, Dict, List, Optional, Tuple


SUPPORTED_LANGUAGES = ("python", "c", "cpp", "java")

LANGUAGE_ALIASES = {
    "python": "python",
    "python3": "python",
    "py": "python",
    "c": "c",
    "c11": "c",
    "cpp": "cpp",
    "c++": "cpp",
    "cc": "cpp",
    "cxx": "cpp",
    "java": "java",
}

LANGUAGE_META: Dict[str, Dict[str, str]] = {
    "python": {"id": "python", "label": "Python 3", "filename": "solution.py", "engine": "python_sandbox_runner"},
    "c": {"id": "c", "label": "C (C11)", "filename": "solution.c", "engine": "c_gcc_runner"},
    "cpp": {"id": "cpp", "label": "C++ (C++17)", "filename": "solution.cpp", "engine": "cpp_gpp_runner"},
    "java": {"id": "java", "label": "Java 17", "filename": "Solution.java", "engine": "java_jdk_runner"},
}


def normalize_language(language: Optional[str]) -> str:
    raw = (language or "python").strip().lower()
    return LANGUAGE_ALIASES.get(raw, "python")


# =========================================================================
# COMMENT & STRING STRIPPING (FOR STATIC SECURITY CHECKS)
# =========================================================================

def _strip_c_comments_and_strings(code: str) -> str:
    pattern = r'("(?:\\.|[^"\\])*")|(\'(?:\\.|[^\'\\])*\')|(//[^\n]*)|(/\*[\s\S]*?\*/)'
    return re.sub(pattern, lambda m: " " if (m.group(3) or m.group(4)) else '""', code)


# =========================================================================
# PYTHON SANDBOX (PRESERVES EXISTING AST GUARD & ISOLATED -I SUBPROCESS)
# =========================================================================

_PY_ALLOWED_IMPORTS = {"math", "collections", "heapq", "itertools", "re", "functools", "bisect", "typing"}
_PY_FORBIDDEN_CALLS = {
    "open", "eval", "exec", "compile", "__import__", "input", "breakpoint",
    "globals", "locals", "vars", "dir", "getattr", "setattr", "delattr",
}


def _validate_python_ast(code: str) -> Optional[str]:
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return f"SyntaxError on line {exc.lineno}: {exc.msg}"

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                mod = alias.name.split(".")[0]
                if mod not in _PY_ALLOWED_IMPORTS:
                    return f"Security restriction: import '{mod}' is not allowed in the coding sandbox."
        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").split(".")[0]
            if mod not in _PY_ALLOWED_IMPORTS:
                return f"Security restriction: import from '{mod}' is not allowed in the coding sandbox."
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in _PY_FORBIDDEN_CALLS:
                return f"Security restriction: built-in '{node.func.id}()' is not permitted in the coding sandbox."
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            return f"Security restriction: dunder attribute access '{node.attr}' is not permitted."
    return None


def _execute_python(src: str, cases: List[Dict[str, Any]], func_name: str) -> Dict[str, Any]:
    err_msg = _validate_python_ast(src)
    if err_msg:
        is_syntax = err_msg.startswith("SyntaxError")
        return {
            "passed_count": 0,
            "total_count": len(cases),
            "results": [],
            "syntax_error": err_msg if is_syntax else None,
            "security_error": None if is_syntax else err_msg,
            "language": "python",
        }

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
                "syntax_error": (proc.stderr or "Execution produced no output.")[:400],
                "security_error": None,
                "language": "python",
            }
        parsed = json.loads(out_raw)
        if parsed.get("error"):
            return {
                "passed_count": 0,
                "total_count": len(cases),
                "results": [],
                "syntax_error": parsed["error"],
                "security_error": None,
                "language": "python",
            }
        results = parsed.get("results") or []
        return {
            "passed_count": sum(1 for r in results if r.get("passed")),
            "total_count": len(cases),
            "results": results,
            "syntax_error": None,
            "security_error": None,
            "language": "python",
        }
    except subprocess.TimeoutExpired:
        return {
            "passed_count": 0,
            "total_count": len(cases),
            "results": [],
            "syntax_error": "Time Limit Exceeded (execution exceeded 3.5s).",
            "security_error": None,
            "language": "python",
        }
    except Exception as exc:
        return {
            "passed_count": 0,
            "total_count": len(cases),
            "results": [],
            "syntax_error": f"Sandbox execution failed: {exc}",
            "security_error": None,
            "language": "python",
        }


# =========================================================================
# TYPE INFERENCE & LITERAL FORMATTERS FOR C / C++ / JAVA HARNESSES
# =========================================================================

def _is_candidate_list(val: Any) -> bool:
    if not isinstance(val, list):
        return False
    if not val:
        return False
    return all(
        isinstance(x, dict) and isinstance(x.get("name"), str) and isinstance(x.get("skills"), list)
        for x in val
    )


def _infer_type(values: List[Any]) -> Optional[str]:
    non_empty = [v for v in values if v is not None]
    if not non_empty:
        return None
    if all(isinstance(v, bool) for v in non_empty):
        return "bool"
    if all(isinstance(v, int) and not isinstance(v, bool) for v in non_empty):
        return "int"
    if all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in non_empty):
        return "double"
    if all(isinstance(v, str) for v in non_empty):
        return "str"
    if all(isinstance(v, list) for v in non_empty):
        if any(_is_candidate_list(v) for v in non_empty):
            return "list_candidate"
        elem_vals = [x for v in non_empty for x in v]
        if not elem_vals:
            return "list_int"
        elem_t = _infer_type(elem_vals)
        if elem_t in ("int", "double", "bool", "str"):
            return f"list_{elem_t}"
    return None


def _infer_signature(cases: List[Dict[str, Any]], func_name: str) -> Tuple[Optional[List[str]], Optional[str], Optional[str]]:
    """Return (arg_types, ret_type, error_msg). Hardcodes exact built-in signatures for empty-array edge cases."""
    known = {
        "compute_f1_score": (["int", "int", "int"], "double"),
        "cosine_similarity": (["list_double", "list_double"], "double"),
        "two_sum_indices": (["list_int", "int"], "list_int"),
        "is_valid_brackets": (["str"], "bool"),
        "allow_requests": (["list_int", "int", "int"], "list_bool"),
        "top_k_similar_candidates": (["list_str", "list_candidate", "int"], "list_str"),
    }
    if func_name in known:
        arg_t, ret_t = known[func_name]
        return arg_t, ret_t, None

    if not cases:
        return None, None, "No test cases configured to infer function signature."
    arg_count = len(cases[0].get("input_args") or [])
    arg_types: List[str] = []
    for i in range(arg_count):
        col = [tc.get("input_args", [])[i] for tc in cases if len(tc.get("input_args", [])) > i]
        t = _infer_type(col)
        if not t:
            return None, None, f"Parameter #{i + 1} uses a complex type supported in Python only."
        arg_types.append(t)
    ret_t = _infer_type([tc.get("expected") for tc in cases])
    if not ret_t or ret_t == "list_candidate":
        return None, None, "Return type uses a complex structure supported in Python only."
    return arg_types, ret_t, None


def _esc_c_str(s: str) -> str:
    return (
        s.replace("\\", "\\\\")
        .replace('"', '\\"')
        .replace("\n", "\\n")
        .replace("\r", "\\r")
        .replace("\t", "\\t")
    )


def _compare_actual(actual: Any, expected: Any) -> bool:
    if isinstance(expected, float) and isinstance(actual, (int, float)) and not isinstance(actual, bool):
        return abs(float(actual) - float(expected)) <= 1e-3
    if isinstance(expected, bool):
        return isinstance(actual, bool) and actual == expected
    if isinstance(expected, list) and isinstance(actual, list):
        if len(expected) != len(actual):
            return False
        return all(_compare_actual(a, e) for a, e in zip(actual, expected))
    return actual == expected


def _error_result(cases: List[Dict[str, Any]], lang: str, syntax_error: Optional[str] = None, security_error: Optional[str] = None) -> Dict[str, Any]:
    return {
        "passed_count": 0,
        "total_count": len(cases),
        "results": [],
        "syntax_error": syntax_error,
        "security_error": security_error,
        "language": lang,
    }


def _clean_compiler_stderr(stderr: str, tmpdir: str) -> str:
    txt = (stderr or "").replace(tmpdir + os.sep, "").replace(tmpdir + "/", "").replace(tmpdir, "")
    return txt.strip()[:1200]


def _build_results_from_actuals(cases: List[Dict[str, Any]], actuals: List[Any], lang: str) -> Dict[str, Any]:
    results = []
    for idx, tc in enumerate(cases):
        expected = tc.get("expected")
        args = tc.get("input_args", [])
        if idx < len(actuals):
            actual = actuals[idx]
            passed = _compare_actual(actual, expected)
            results.append({
                "case": idx + 1,
                "input": args,
                "expected": expected,
                "actual": actual,
                "passed": bool(passed),
                "stdout": "",
                "error": None,
            })
        else:
            results.append({
                "case": idx + 1,
                "input": args,
                "expected": expected,
                "actual": None,
                "passed": False,
                "stdout": "",
                "error": "No output returned for this test case.",
            })
    return {
        "passed_count": sum(1 for r in results if r["passed"]),
        "total_count": len(cases),
        "results": results,
        "syntax_error": None,
        "security_error": None,
        "language": lang,
    }


def _parse_actuals_stdout(raw: str) -> Tuple[Optional[List[Any]], Optional[str]]:
    text = (raw or "").strip()
    if not text:
        return None, "Execution produced no output."
    # Grab the last line starting with '{' in case user code printed debug output
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    json_line = next((ln for ln in reversed(lines) if ln.startswith("{") and ln.endswith("}")), None)
    if not json_line:
        return None, f"Could not parse runner output: {text[:300]}"
    try:
        parsed = json.loads(json_line)
        if parsed.get("error"):
            return None, str(parsed["error"])
        if isinstance(parsed.get("actuals"), list):
            return parsed["actuals"], None
        return None, "Runner returned unexpected output format."
    except Exception as exc:
        return None, f"Invalid runner output: {exc}"


# =========================================================================
# C (GCC / C11) RUNNER
# =========================================================================

_C_FORBIDDEN_HEADERS = (
    "windows.h", "winsock.h", "winsock2.h", "unistd.h", "sys/socket.h",
    "sys/types.h", "fcntl.h", "process.h", "dirent.h", "signal.h", "pthread.h",
)
_C_FORBIDDEN_REGEX = re.compile(
    r"\b(system|popen|pclose|execv|execl|execlp|execvp|execve|fork|vfork|"
    r"fopen|freopen|fdopen|remove|unlink|rename|mkdir|rmdir|socket|connect|"
    r"getenv|setenv|putenv|asm|__asm|__asm__|main)\s*(?:\(|$|\{)"
)


def _validate_c_or_cpp(code: str, is_cpp: bool) -> Optional[str]:
    stripped = _strip_c_comments_and_strings(code)
    for inc in re.findall(r"#\s*include\s*[<\"]([^>\"]+)[>\"]", stripped):
        inc_low = inc.strip().lower()
        if inc_low in _C_FORBIDDEN_HEADERS or inc_low.startswith("sys/") or inc_low.startswith("net") or inc_low.startswith("arpa/"):
            return f"Security restriction: header '{inc}' is not allowed in the coding sandbox."
        if is_cpp and inc_low in ("fstream", "filesystem", "thread", "future", "experimental/filesystem"):
            return f"Security restriction: header '<{inc}>' is not allowed in the coding sandbox."

    if re.search(r"\b(?:std::)?(?:ifstream|ofstream|fstream|filesystem|thread)\b", stripped) and is_cpp:
        return "Security restriction: file I/O and threading APIs are not permitted in the coding sandbox."

    m = _C_FORBIDDEN_REGEX.search(stripped)
    if m:
        token = m.group(1)
        if token == "main":
            return "Please implement only the required function — do not define main()."
        return f"Security restriction: '{token}' is not permitted in the coding sandbox."
    return None


def _c_print_ret(ret_t: str, expr: str) -> str:
    if ret_t == "int":
        return f'printf("%d", (int)({expr}));'
    if ret_t == "double":
        return f'{{ double _v = (double)({expr}); if (isnan(_v) || isinf(_v)) printf("0.0"); else printf("%.6g", _v); }}'
    if ret_t == "bool":
        return f'printf("%s", ({expr}) ? "true" : "false");'
    if ret_t == "str":
        return f'c_print_json_str({expr});'
    if ret_t == "list_int":
        return f'printf("["); for (int _i = 0; _i < _rs; _i++) {{ if (_i) printf(","); printf("%d", _res[_i]); }} printf("]");'
    if ret_t == "list_double":
        return f'printf("["); for (int _i = 0; _i < _rs; _i++) {{ if (_i) printf(","); printf("%.6g", _res[_i]); }} printf("]");'
    if ret_t == "list_bool":
        return f'printf("["); for (int _i = 0; _i < _rs; _i++) {{ if (_i) printf(","); printf("%s", _res[_i] ? "true" : "false"); }} printf("]");'
    if ret_t == "list_str":
        return f'printf("["); for (int _i = 0; _i < _rs; _i++) {{ if (_i) printf(","); c_print_json_str(_res[_i]); }} printf("]");'
    return 'printf("null");'


def _generate_c_harness(cases: List[Dict[str, Any]], func_name: str, arg_types: List[str], ret_t: str) -> str:
    lines = [
        "#include <stdio.h>",
        "#include <stdlib.h>",
        "#include <stdbool.h>",
        "#include <string.h>",
        "#include <math.h>",
        "",
        "typedef struct {",
        "    const char* name;",
        "    const char** skills;",
        "    int skill_count;",
        "} Candidate;",
        "",
        "static void c_print_json_str(const char* s) {",
        '    if (!s) { printf("null"); return; }',
        '    putchar(\'"\');',
        "    for (; *s; s++) {",
        "        unsigned char ch = (unsigned char)*s;",
        '        if (ch == \'"\') printf("\\\\\\"");',
        '        else if (ch == \'\\\\\') printf("\\\\\\\\");',
        '        else if (ch == \'\\n\') printf("\\\\n");',
        '        else if (ch == \'\\r\') printf("\\\\r");',
        '        else if (ch == \'\\t\') printf("\\\\t");',
        "        else putchar(ch);",
        "    }",
        '    putchar(\'"\');',
        "}",
        "",
        '#include "solution.c"',
        "",
        "int main(void) {",
        '    printf("{\\"actuals\\":[");',
    ]

    for idx, tc in enumerate(cases):
        if idx > 0:
            lines.append('    printf(",");')
        lines.append("    {")
        call_args: List[str] = []
        for ai, (at, val) in enumerate(zip(arg_types, tc.get("input_args", []))):
            vname = f"a{ai}"
            if at == "int":
                lines.append(f"        int {vname} = {int(val)};")
                call_args.append(vname)
            elif at == "double":
                lines.append(f"        double {vname} = {float(val)!r};")
                call_args.append(vname)
            elif at == "bool":
                lines.append(f"        bool {vname} = {'true' if val else 'false'};")
                call_args.append(vname)
            elif at == "str":
                lines.append(f'        const char* {vname} = "{_esc_c_str(str(val))}";')
                call_args.append(vname)
            elif at == "list_int":
                arr = val or []
                if arr:
                    elems = ", ".join(str(int(x)) for x in arr)
                    lines.append(f"        int {vname}[] = {{{elems}}};")
                    call_args.extend([vname, str(len(arr))])
                else:
                    lines.append(f"        int* {vname} = NULL;")
                    call_args.extend([vname, "0"])
            elif at == "list_double":
                arr = val or []
                if arr:
                    elems = ", ".join(repr(float(x)) for x in arr)
                    lines.append(f"        double {vname}[] = {{{elems}}};")
                    call_args.extend([vname, str(len(arr))])
                else:
                    lines.append(f"        double* {vname} = NULL;")
                    call_args.extend([vname, "0"])
            elif at == "list_bool":
                arr = val or []
                if arr:
                    elems = ", ".join("true" if x else "false" for x in arr)
                    lines.append(f"        bool {vname}[] = {{{elems}}};")
                    call_args.extend([vname, str(len(arr))])
                else:
                    lines.append(f"        bool* {vname} = NULL;")
                    call_args.extend([vname, "0"])
            elif at == "list_str":
                arr = val or []
                if arr:
                    elems = ", ".join(f'"{_esc_c_str(str(x))}"' for x in arr)
                    lines.append(f"        const char* {vname}[] = {{{elems}}};")
                    call_args.extend([vname, str(len(arr))])
                else:
                    lines.append(f"        const char** {vname} = NULL;")
                    call_args.extend([vname, "0"])
            elif at == "list_candidate":
                cands = val or []
                if cands:
                    cand_inits = []
                    for ci, cobj in enumerate(cands):
                        sk_arr = cobj.get("skills") or []
                        sk_var = f"{vname}_sk_{ci}"
                        if sk_arr:
                            sk_elems = ", ".join(f'"{_esc_c_str(str(x))}"' for x in sk_arr)
                            lines.append(f"        const char* {sk_var}[] = {{{sk_elems}}};")
                        else:
                            lines.append(f"        const char** {sk_var} = NULL;")
                        cname = _esc_c_str(str(cobj.get("name", "")))
                        cand_inits.append(f'{{"{cname}", {sk_var}, {len(sk_arr)}}}')
                    lines.append(f"        Candidate {vname}[] = {{{', '.join(cand_inits)}}};")
                    call_args.extend([vname, str(len(cands))])
                else:
                    lines.append(f"        Candidate* {vname} = NULL;")
                    call_args.extend([vname, "0"])

        is_list_ret = ret_t.startswith("list_")
        if is_list_ret:
            c_ret_ptr = {
                "list_int": "int*",
                "list_double": "double*",
                "list_bool": "bool*",
                "list_str": "char**",
            }[ret_t]
            lines.append("        int _rs = 0;")
            call_args.append("&_rs")
            lines.append(f"        {c_ret_ptr} _res = {func_name}({', '.join(call_args)});")
            lines.append(f"        {_c_print_ret(ret_t, '_res')}")
        else:
            lines.append(f"        {_c_print_ret(ret_t, f'{func_name}({chr(44).join(call_args)})')}")
        lines.append("    }")

    lines.extend([
        '    printf("]}\\n");',
        "    return 0;",
        "}",
    ])
    return "\n".join(lines)


def _execute_c(src: str, cases: List[Dict[str, Any]], func_name: str) -> Dict[str, Any]:
    sec_err = _validate_c_or_cpp(src, is_cpp=False)
    if sec_err:
        return _error_result(cases, "c", security_error=sec_err)

    gcc = shutil.which("gcc")
    if not gcc:
        return _error_result(cases, "c", syntax_error="C compiler (gcc) is not installed on this machine.")

    arg_types, ret_t, sig_err = _infer_signature(cases, func_name)
    if sig_err or not arg_types or not ret_t:
        return _error_result(cases, "c", syntax_error=sig_err or "Could not infer C function signature.")

    with tempfile.TemporaryDirectory() as tmpdir:
        sol_path = os.path.join(tmpdir, "solution.c")
        main_path = os.path.join(tmpdir, "main.c")
        exe_path = os.path.join(tmpdir, "runner.exe" if os.name == "nt" else "runner")
        with open(sol_path, "w", encoding="utf-8") as f:
            f.write(src)
        with open(main_path, "w", encoding="utf-8") as f:
            f.write(_generate_c_harness(cases, func_name, arg_types, ret_t))

        try:
            comp = subprocess.run(
                [gcc, "-O1", "-std=c11", main_path, "-I", tmpdir, "-lm", "-o", exe_path],
                capture_output=True,
                text=True,
                timeout=8.0,
            )
        except OSError as exc:
            return _error_result(
                cases, "c",
                syntax_error=(
                    f"C compiler (gcc) could not start in this runtime ({exc}). "
                    "Use MinGW-w64 (64-bit) locally, or switch to Python/Java."
                ),
            )
        except subprocess.TimeoutExpired:
            return _error_result(cases, "c", syntax_error="Compilation timed out (exceeded 8.0s).")

        if comp.returncode != 0:
            err_txt = _clean_compiler_stderr(comp.stderr or comp.stdout, tmpdir)
            if "DLL Relocation" in err_txt:
                err_txt = (
                    "Local 32-bit MinGW gcc was blocked by Windows DLL relocation in this environment. "
                    "Try running the backend normally in your terminal (or install 64-bit MinGW-w64), or switch to Python/Java."
                )
            return _error_result(cases, "c", syntax_error=f"Compilation Error:\n{err_txt}")

        try:
            run_proc = subprocess.run([exe_path], capture_output=True, text=True, timeout=3.0)
        except subprocess.TimeoutExpired:
            return _error_result(cases, "c", syntax_error="Time Limit Exceeded (execution exceeded 3.0s).")
        except OSError as exc:
            return _error_result(cases, "c", syntax_error=f"Runtime error: {exc}")

        if run_proc.returncode != 0:
            err_msg = _clean_compiler_stderr(run_proc.stderr, tmpdir) or f"Process exited with code {run_proc.returncode}"
            return _error_result(cases, "c", syntax_error=f"Runtime Error: {err_msg}")

        actuals, parse_err = _parse_actuals_stdout(run_proc.stdout)
        if parse_err or actuals is None:
            return _error_result(cases, "c", syntax_error=parse_err or "Invalid output.")
        return _build_results_from_actuals(cases, actuals, "c")


# =========================================================================
# C++ (G++ / C++17) RUNNER
# =========================================================================

def _cpp_print_fn() -> str:
    return """
static void cpp_print_json(int v) { std::cout << v; }
static void cpp_print_json(double v) {
    if (std::isnan(v) || std::isinf(v)) std::cout << "0.0";
    else std::cout << std::setprecision(6) << v;
}
static void cpp_print_json(bool v) { std::cout << (v ? "true" : "false"); }
static void cpp_print_json(const std::string& s) {
    std::cout << '"';
    for (unsigned char ch : s) {
        if (ch == '"') std::cout << "\\\\\\"";
        else if (ch == '\\\\') std::cout << "\\\\\\\\";
        else if (ch == '\\n') std::cout << "\\\\n";
        else if (ch == '\\r') std::cout << "\\\\r";
        else if (ch == '\\t') std::cout << "\\\\t";
        else std::cout << (char)ch;
    }
    std::cout << '"';
}
template <typename T>
static void cpp_print_json(const std::vector<T>& vec) {
    std::cout << '[';
    for (size_t i = 0; i < vec.size(); ++i) {
        if (i > 0) std::cout << ',';
        cpp_print_json(vec[i]);
    }
    std::cout << ']';
}
static void cpp_print_json(const std::vector<bool>& vec) {
    std::cout << '[';
    for (size_t i = 0; i < vec.size(); ++i) {
        if (i > 0) std::cout << ',';
        std::cout << (vec[i] ? "true" : "false");
    }
    std::cout << ']';
}
"""


def _generate_cpp_harness(cases: List[Dict[str, Any]], func_name: str, arg_types: List[str]) -> str:
    lines = [
        "#include <algorithm>",
        "#include <cmath>",
        "#include <deque>",
        "#include <iomanip>",
        "#include <iostream>",
        "#include <limits>",
        "#include <map>",
        "#include <numeric>",
        "#include <queue>",
        "#include <set>",
        "#include <sstream>",
        "#include <stack>",
        "#include <string>",
        "#include <unordered_map>",
        "#include <unordered_set>",
        "#include <utility>",
        "#include <vector>",
        "",
        "struct Candidate {",
        "    std::string name;",
        "    std::vector<std::string> skills;",
        "};",
        _cpp_print_fn(),
        '#include "solution.cpp"',
        "",
        "int main() {",
        '    std::cout << "{\\"actuals\\":[";',
    ]

    for idx, tc in enumerate(cases):
        if idx > 0:
            lines.append('    std::cout << ",";')
        lines.append("    {")
        call_args: List[str] = []
        for ai, (at, val) in enumerate(zip(arg_types, tc.get("input_args", []))):
            vname = f"a{ai}"
            if at == "int":
                lines.append(f"        int {vname} = {int(val)};")
            elif at == "double":
                lines.append(f"        double {vname} = {float(val)!r};")
            elif at == "bool":
                lines.append(f"        bool {vname} = {'true' if val else 'false'};")
            elif at == "str":
                lines.append(f'        std::string {vname} = "{_esc_c_str(str(val))}";')
            elif at == "list_int":
                elems = ", ".join(str(int(x)) for x in (val or []))
                lines.append(f"        std::vector<int> {vname} = {{{elems}}};")
            elif at == "list_double":
                elems = ", ".join(repr(float(x)) for x in (val or []))
                lines.append(f"        std::vector<double> {vname} = {{{elems}}};")
            elif at == "list_bool":
                elems = ", ".join("true" if x else "false" for x in (val or []))
                lines.append(f"        std::vector<bool> {vname} = {{{elems}}};")
            elif at == "list_str":
                elems = ", ".join(f'"{_esc_c_str(str(x))}"' for x in (val or []))
                lines.append(f"        std::vector<std::string> {vname} = {{{elems}}};")
            elif at == "list_candidate":
                items = []
                for cobj in (val or []):
                    cname = _esc_c_str(str(cobj.get("name", "")))
                    sk = ", ".join(f'"{_esc_c_str(str(x))}"' for x in (cobj.get("skills") or []))
                    items.append(f'{{"{cname}", {{{sk}}}}}')
                lines.append(f"        std::vector<Candidate> {vname} = {{{', '.join(items)}}};")
            call_args.append(vname)
        lines.append(f"        auto _res = {func_name}({', '.join(call_args)});")
        lines.append("        cpp_print_json(_res);")
        lines.append("    }")

    lines.extend([
        '    std::cout << "]}\\n";',
        "    return 0;",
        "}",
    ])
    return "\n".join(lines)


def _execute_cpp(src: str, cases: List[Dict[str, Any]], func_name: str) -> Dict[str, Any]:
    sec_err = _validate_c_or_cpp(src, is_cpp=True)
    if sec_err:
        return _error_result(cases, "cpp", security_error=sec_err)

    gpp = shutil.which("g++")
    if not gpp:
        return _error_result(cases, "cpp", syntax_error="C++ compiler (g++) is not installed on this machine.")

    arg_types, ret_t, sig_err = _infer_signature(cases, func_name)
    if sig_err or not arg_types or not ret_t:
        return _error_result(cases, "cpp", syntax_error=sig_err or "Could not infer C++ function signature.")

    with tempfile.TemporaryDirectory() as tmpdir:
        sol_path = os.path.join(tmpdir, "solution.cpp")
        main_path = os.path.join(tmpdir, "main.cpp")
        exe_path = os.path.join(tmpdir, "runner.exe" if os.name == "nt" else "runner")
        with open(sol_path, "w", encoding="utf-8") as f:
            f.write(src)
        with open(main_path, "w", encoding="utf-8") as f:
            f.write(_generate_cpp_harness(cases, func_name, arg_types))

        try:
            comp = subprocess.run(
                [gpp, "-O1", "-std=c++17", main_path, "-I", tmpdir, "-o", exe_path],
                capture_output=True,
                text=True,
                timeout=10.0,
            )
        except OSError as exc:
            return _error_result(
                cases, "cpp",
                syntax_error=(
                    f"C++ compiler (g++) could not start in this runtime ({exc}). "
                    "Use MinGW-w64 (64-bit) locally, or switch to Python/Java."
                ),
            )
        except subprocess.TimeoutExpired:
            return _error_result(cases, "cpp", syntax_error="Compilation timed out (exceeded 10.0s).")

        if comp.returncode != 0:
            err_txt = _clean_compiler_stderr(comp.stderr or comp.stdout, tmpdir)
            if "DLL Relocation" in err_txt:
                err_txt = (
                    "Local 32-bit MinGW g++ was blocked by Windows DLL relocation in this environment. "
                    "Try running the backend normally in your terminal (or install 64-bit MinGW-w64), or switch to Python/Java."
                )
            return _error_result(cases, "cpp", syntax_error=f"Compilation Error:\n{err_txt}")

        try:
            run_proc = subprocess.run([exe_path], capture_output=True, text=True, timeout=3.0)
        except subprocess.TimeoutExpired:
            return _error_result(cases, "cpp", syntax_error="Time Limit Exceeded (execution exceeded 3.0s).")
        except OSError as exc:
            return _error_result(cases, "cpp", syntax_error=f"Runtime error: {exc}")

        if run_proc.returncode != 0:
            err_msg = _clean_compiler_stderr(run_proc.stderr, tmpdir) or f"Process exited with code {run_proc.returncode}"
            return _error_result(cases, "cpp", syntax_error=f"Runtime Error: {err_msg}")

        actuals, parse_err = _parse_actuals_stdout(run_proc.stdout)
        if parse_err or actuals is None:
            return _error_result(cases, "cpp", syntax_error=parse_err or "Invalid output.")
        return _build_results_from_actuals(cases, actuals, "cpp")


# =========================================================================
# JAVA (JDK 17) RUNNER
# =========================================================================

_JAVA_FORBIDDEN_REGEX = re.compile(
    r"\b(Runtime|ProcessBuilder|Process|java\.io\.File|java\.nio\.file|java\.net|"
    r"java\.lang\.reflect|javax\.script|ClassLoader|SecurityManager|Thread|Runnable|"
    r"System\s*\.\s*(?:exit|getProperty|getenv|load|loadLibrary)|public\s+static\s+void\s+main)\b"
)


def _validate_java(code: str) -> Optional[str]:
    stripped = _strip_c_comments_and_strings(code)
    if re.search(r"^\s*package\s+", stripped, flags=re.MULTILINE):
        return "Please do not declare a package statement in Solution.java."
    m = _JAVA_FORBIDDEN_REGEX.search(stripped)
    if m:
        tok = m.group(1)
        if "main" in tok:
            return "Please implement the required method inside class Solution — do not define main()."
        return f"Security restriction: '{tok}' is not permitted in the coding sandbox."
    return None


def _generate_java_candidate_class() -> str:
    return (
        "import java.util.*;\n"
        "class Candidate {\n"
        "    public String name;\n"
        "    public List<String> skills;\n"
        "    public Candidate(String name, List<String> skills) {\n"
        "        this.name = name;\n"
        "        this.skills = skills;\n"
        "    }\n"
        "}\n"
    )


def _generate_java_harness(cases: List[Dict[str, Any]], func_name: str, arg_types: List[str]) -> str:
    lines = [
        "import java.util.*;",
        "",
        "public class Main {",
        "    private static String esc(String s) {",
        '        if (s == null) return "null";',
        '        StringBuilder sb = new StringBuilder("\\"");',
        "        for (int i = 0; i < s.length(); i++) {",
        "            char c = s.charAt(i);",
        '            if (c == \'"\') sb.append("\\\\\\"");',
        '            else if (c == \'\\\\\') sb.append("\\\\\\\\");',
        '            else if (c == \'\\n\') sb.append("\\\\n");',
        '            else if (c == \'\\r\') sb.append("\\\\r");',
        '            else if (c == \'\\t\') sb.append("\\\\t");',
        "            else sb.append(c);",
        "        }",
        '        return sb.append(\'"\').toString();',
        "    }",
        "    private static String toJson(Object obj) {",
        '        if (obj == null) return "null";',
        "        if (obj instanceof Boolean || obj instanceof Integer || obj instanceof Long) return String.valueOf(obj);",
        "        if (obj instanceof Double || obj instanceof Float) {",
        "            double d = ((Number) obj).doubleValue();",
        '            if (Double.isNaN(d) || Double.isInfinite(d)) return "0.0";',
        "            return String.valueOf(d);",
        "        }",
        "        if (obj instanceof String) return esc((String) obj);",
        "        if (obj instanceof int[]) {",
        "            int[] arr = (int[]) obj;",
        '            StringBuilder sb = new StringBuilder("[");',
        '            for (int i = 0; i < arr.length; i++) { if (i > 0) sb.append(","); sb.append(arr[i]); }',
        '            return sb.append("]").toString();',
        "        }",
        "        if (obj instanceof double[]) {",
        "            double[] arr = (double[]) obj;",
        '            StringBuilder sb = new StringBuilder("[");',
        '            for (int i = 0; i < arr.length; i++) { if (i > 0) sb.append(","); sb.append(arr[i]); }',
        '            return sb.append("]").toString();',
        "        }",
        "        if (obj instanceof boolean[]) {",
        "            boolean[] arr = (boolean[]) obj;",
        '            StringBuilder sb = new StringBuilder("[");',
        '            for (int i = 0; i < arr.length; i++) { if (i > 0) sb.append(","); sb.append(arr[i]); }',
        '            return sb.append("]").toString();',
        "        }",
        "        if (obj instanceof String[]) {",
        "            String[] arr = (String[]) obj;",
        '            StringBuilder sb = new StringBuilder("[");',
        '            for (int i = 0; i < arr.length; i++) { if (i > 0) sb.append(","); sb.append(esc(arr[i])); }',
        '            return sb.append("]").toString();',
        "        }",
        "        if (obj instanceof List<?>) {",
        "            List<?> list = (List<?>) obj;",
        '            StringBuilder sb = new StringBuilder("[");',
        '            for (int i = 0; i < list.size(); i++) { if (i > 0) sb.append(","); sb.append(toJson(list.get(i))); }',
        '            return sb.append("]").toString();',
        "        }",
        "        return esc(String.valueOf(obj));",
        "    }",
        "    public static void main(String[] args) {",
        "        Solution sol = new Solution();",
        '        StringBuilder out = new StringBuilder("{\\"actuals\\":[");',
    ]

    for idx, tc in enumerate(cases):
        if idx > 0:
            lines.append('        out.append(",");')
        lines.append("        try {")
        call_args: List[str] = []
        for ai, (at, val) in enumerate(zip(arg_types, tc.get("input_args", []))):
            vname = f"a{ai}"
            if at == "int":
                lines.append(f"            int {vname} = {int(val)};")
            elif at == "double":
                lines.append(f"            double {vname} = {float(val)!r};")
            elif at == "bool":
                lines.append(f"            boolean {vname} = {'true' if val else 'false'};")
            elif at == "str":
                lines.append(f'            String {vname} = "{_esc_c_str(str(val))}";')
            elif at == "list_int":
                elems = ", ".join(str(int(x)) for x in (val or []))
                lines.append(f"            int[] {vname} = new int[]{{{elems}}};")
            elif at == "list_double":
                elems = ", ".join(repr(float(x)) for x in (val or []))
                lines.append(f"            double[] {vname} = new double[]{{{elems}}};")
            elif at == "list_bool":
                elems = ", ".join("true" if x else "false" for x in (val or []))
                lines.append(f"            boolean[] {vname} = new boolean[]{{{elems}}};")
            elif at == "list_str":
                elems = ", ".join(f'"{_esc_c_str(str(x))}"' for x in (val or []))
                lines.append(f"            List<String> {vname} = Arrays.asList({elems});")
            elif at == "list_candidate":
                c_items = []
                for cobj in (val or []):
                    cname = _esc_c_str(str(cobj.get("name", "")))
                    sk = ", ".join(f'"{_esc_c_str(str(x))}"' for x in (cobj.get("skills") or []))
                    c_items.append(f'new Candidate("{cname}", Arrays.asList({sk}))')
                lines.append(f"            List<Candidate> {vname} = Arrays.asList({', '.join(c_items)});")
            call_args.append(vname)
        lines.append(f"            Object _res = sol.{func_name}({', '.join(call_args)});")
        lines.append("            out.append(toJson(_res));")
        lines.append("        } catch (Throwable _t) {")
        lines.append('            System.out.println("{\\"error\\":" + esc(_t.getClass().getSimpleName() + ": " + _t.getMessage()) + "}");')
        lines.append("            return;")
        lines.append("        }")

    lines.extend([
        '        out.append("]}");',
        "        System.out.println(out.toString());",
        "    }",
        "}",
    ])
    return "\n".join(lines)


def _execute_java(src: str, cases: List[Dict[str, Any]], func_name: str) -> Dict[str, Any]:
    sec_err = _validate_java(src)
    if sec_err:
        return _error_result(cases, "java", security_error=sec_err)

    javac = shutil.which("javac")
    java_bin = shutil.which("java")
    if not javac or not java_bin:
        return _error_result(cases, "java", syntax_error="Java JDK (javac/java) is not installed on this machine.")

    arg_types, ret_t, sig_err = _infer_signature(cases, func_name)
    if sig_err or not arg_types or not ret_t:
        return _error_result(cases, "java", syntax_error=sig_err or "Could not infer Java method signature.")

    with tempfile.TemporaryDirectory() as tmpdir:
        cand_path = os.path.join(tmpdir, "Candidate.java")
        sol_path = os.path.join(tmpdir, "Solution.java")
        main_path = os.path.join(tmpdir, "Main.java")
        with open(cand_path, "w", encoding="utf-8") as f:
            f.write(_generate_java_candidate_class())
        with open(sol_path, "w", encoding="utf-8") as f:
            f.write(src)
        with open(main_path, "w", encoding="utf-8") as f:
            f.write(_generate_java_harness(cases, func_name, arg_types))

        try:
            comp = subprocess.run(
                [javac, "-encoding", "UTF-8", cand_path, sol_path, main_path],
                capture_output=True,
                text=True,
                timeout=12.0,
            )
        except OSError as exc:
            return _error_result(cases, "java", syntax_error=f"Java compiler (javac) could not start: {exc}")
        except subprocess.TimeoutExpired:
            return _error_result(cases, "java", syntax_error="Compilation timed out (exceeded 12.0s).")

        if comp.returncode != 0:
            err_txt = _clean_compiler_stderr(comp.stderr or comp.stdout, tmpdir)
            return _error_result(cases, "java", syntax_error=f"Compilation Error:\n{err_txt}")

        try:
            run_proc = subprocess.run(
                [java_bin, "-Xmx128m", "-cp", tmpdir, "Main"],
                capture_output=True,
                text=True,
                timeout=4.0,
            )
        except subprocess.TimeoutExpired:
            return _error_result(cases, "java", syntax_error="Time Limit Exceeded (execution exceeded 4.0s).")
        except OSError as exc:
            return _error_result(cases, "java", syntax_error=f"Runtime error: {exc}")

        if run_proc.returncode != 0:
            err_msg = _clean_compiler_stderr(run_proc.stderr, tmpdir) or f"Process exited with code {run_proc.returncode}"
            return _error_result(cases, "java", syntax_error=f"Runtime Error: {err_msg}")

        actuals, parse_err = _parse_actuals_stdout(run_proc.stdout)
        if parse_err or actuals is None:
            return _error_result(cases, "java", syntax_error=parse_err or "Invalid output.")
        return _build_results_from_actuals(cases, actuals, "java")


# =========================================================================
# UNIFIED DISPATCHER
# =========================================================================

def execute_coding_submission(
    code: str,
    test_spec: Dict[str, Any],
    language: str = "python",
    only_samples: bool = False,
) -> Dict[str, Any]:
    """Safely compile/run candidate code in Python, C, C++, or Java against test cases."""
    lang = normalize_language(language)
    src = (code or "").strip()
    if not src:
        return _error_result([], lang, syntax_error="No code submitted.")

    cases = list((test_spec or {}).get("test_cases") or [])
    if only_samples:
        cases = cases[:2]
    func_name = str((test_spec or {}).get("function_name") or "").strip()
    if not func_name:
        return _error_result(cases, lang, syntax_error="Missing target function name in challenge specification.")

    if lang == "c":
        return _execute_c(src, cases, func_name)
    if lang == "cpp":
        return _execute_cpp(src, cases, func_name)
    if lang == "java":
        return _execute_java(src, cases, func_name)
    return _execute_python(src, cases, func_name)
