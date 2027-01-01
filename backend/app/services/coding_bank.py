"""
Categorized Multi-Language Coding Challenge Bank (Python, C, C++, Java).
Organized into 4 recruiter-selectable categories:
  - ai_ml: AI & Machine Learning math/metrics
  - dsa: Data Structures & Algorithms
  - backend: Backend & System Design utilities
  - strings_arrays: String & Array manipulation

Every challenge uses primitive or 1D-array signatures (plus the explicit `Candidate`
struct/class on `top_k_similar_candidates`) supported natively by `code_runner.py`.
"""

from typing import Any, Dict, List

CODING_CATEGORY_META: List[Dict[str, str]] = [
    {"id": "ai_ml", "label": "AI / ML"},
    {"id": "dsa", "label": "DSA"},
    {"id": "backend", "label": "Backend / System Design"},
    {"id": "strings_arrays", "label": "Strings & Arrays"},
]

ROLE_TRACK_TO_CODING_CATEGORIES: Dict[str, List[str]] = {
    "ai_ml": ["ai_ml", "dsa", "strings_arrays", "backend"],
    "data_engineering": ["ai_ml", "dsa", "strings_arrays", "backend"],
    "backend": ["backend", "dsa", "strings_arrays", "ai_ml"],
    "cloud_devops": ["backend", "dsa", "strings_arrays", "ai_ml"],
    "frontend": ["strings_arrays", "dsa", "backend", "ai_ml"],
    "full_stack": ["dsa", "backend", "strings_arrays", "ai_ml"],
    "qa_security": ["strings_arrays", "backend", "dsa", "ai_ml"],
    "general": ["dsa", "strings_arrays", "backend", "ai_ml"],
}

CODING_CHALLENGE_BANK: Dict[str, List[Dict[str, Any]]] = {
    # =========================================================================
    # CATEGORY 1: AI / MACHINE LEARNING (6 challenges)
    # =========================================================================
    "ai_ml": [
        {
            "difficulty_level": "Basic",
            "category": "AI / ML — Metrics",
            "topic_key": "ai_ml",
            "question_text": (
                "Implement `compute_f1_score(tp, fp, fn)` that returns the F1 score rounded to 4 decimal places.\n"
                "Rules: Precision = tp / (tp + fp), Recall = tp / (tp + fn), F1 = 2 * P * R / (P + R).\n"
                "Return `0.0` if `(tp + fp) == 0`, `(tp + fn) == 0`, or `(P + R) == 0`."
            ),
            "function_name": "compute_f1_score",
            "starter_code": "def compute_f1_score(tp: int, fp: int, fn: int) -> float:\n    # Write your solution here\n    pass\n",
            "starter_codes": {
                "python": "def compute_f1_score(tp: int, fp: int, fn: int) -> float:\n    # Write your solution here\n    pass\n",
                "c": "#include <math.h>\n\ndouble compute_f1_score(int tp, int fp, int fn) {\n    // Return F1 score rounded to 4 decimal places\n    return 0.0;\n}\n",
                "cpp": "#include <cmath>\n\ndouble compute_f1_score(int tp, int fp, int fn) {\n    // Return F1 score rounded to 4 decimal places\n    return 0.0;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public double compute_f1_score(int tp, int fp, int fn) {\n        // Return F1 score rounded to 4 decimal places\n        return 0.0;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [8, 2, 2], "expected": 0.8},
                {"input_args": [0, 0, 5], "expected": 0.0},
            ],
            "test_cases": [
                {"input_args": [8, 2, 2], "expected": 0.8},
                {"input_args": [0, 0, 5], "expected": 0.0},
                {"input_args": [0, 4, 0], "expected": 0.0},
                {"input_args": [10, 5, 2], "expected": 0.7407},
                {"input_args": [0, 0, 0], "expected": 0.0},
            ],
            "expected_topics": ["precision", "recall", "zero division guard"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "AI / ML — Vector Math",
            "topic_key": "ai_ml",
            "question_text": (
                "Implement `cosine_similarity(vec_a, vec_b)` for two equal-length float lists `vec_a` and `vec_b`.\n"
                "Return cosine similarity rounded to 4 decimal places, or `0.0` if either vector has zero norm or lists are empty."
            ),
            "function_name": "cosine_similarity",
            "starter_code": "import math\n\ndef cosine_similarity(vec_a: list, vec_b: list) -> float:\n    # Write your solution here\n    pass\n",
            "starter_codes": {
                "python": "import math\n\ndef cosine_similarity(vec_a: list, vec_b: list) -> float:\n    # Write your solution here\n    pass\n",
                "c": "#include <math.h>\n\ndouble cosine_similarity(const double* vec_a, int vec_a_size, const double* vec_b, int vec_b_size) {\n    // Write your solution here\n    return 0.0;\n}\n",
                "cpp": "#include <vector>\n#include <cmath>\n\ndouble cosine_similarity(const std::vector<double>& vec_a, const std::vector<double>& vec_b) {\n    // Write your solution here\n    return 0.0;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public double cosine_similarity(double[] vec_a, double[] vec_b) {\n        // Write your solution here\n        return 0.0;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[1.0, 0.0], [1.0, 0.0]], "expected": 1.0},
                {"input_args": [[1.0, 0.0], [0.0, 1.0]], "expected": 0.0},
            ],
            "test_cases": [
                {"input_args": [[1.0, 0.0], [1.0, 0.0]], "expected": 1.0},
                {"input_args": [[1.0, 0.0], [0.0, 1.0]], "expected": 0.0},
                {"input_args": [[1.0, 2.0, 3.0], [2.0, 4.0, 6.0]], "expected": 1.0},
                {"input_args": [[0.0, 0.0], [1.0, 2.0]], "expected": 0.0},
                {"input_args": [[3.0, 4.0], [4.0, 3.0]], "expected": 0.96},
            ],
            "expected_topics": ["dot product", "L2 norm", "vector math"],
        },
        {
            "difficulty_level": "Advanced",
            "category": "AI / ML — Ranking",
            "topic_key": "ai_ml",
            "question_text": (
                "Implement `top_k_similar_candidates(query_skills, candidates, k)`.\n"
                "`candidates` is a list of dicts: `{\"name\": str, \"skills\": list[str]}`.\n"
                "Using case-insensitive Jaccard similarity = `|A & B| / |A | B|` (0.0 if union empty), return the names of the top `k` candidates sorted by highest Jaccard score descending (tie-break alphabetically by `name` ascending)."
            ),
            "function_name": "top_k_similar_candidates",
            "starter_code": "def top_k_similar_candidates(query_skills: list, candidates: list, k: int) -> list:\n    # Write your solution here\n    pass\n",
            "starter_codes": {
                "python": "def top_k_similar_candidates(query_skills: list, candidates: list, k: int) -> list:\n    # Write your solution here\n    pass\n",
                "c": "#include <stdlib.h>\n#include <string.h>\n#include <ctype.h>\n\n// Candidate struct provided: { const char* name; const char** skills; int skill_count; }\nchar** top_k_similar_candidates(\n    const char** query_skills, int query_count,\n    const Candidate* candidates, int cand_count,\n    int k, int* return_size\n) {\n    // Write your solution here\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <algorithm>\n#include <cctype>\n#include <string>\n#include <unordered_set>\n#include <vector>\n\n// Candidate struct provided: { std::string name; std::vector<std::string> skills; }\nstd::vector<std::string> top_k_similar_candidates(\n    const std::vector<std::string>& query_skills,\n    const std::vector<Candidate>& candidates,\n    int k\n) {\n    // Write your solution here\n    return {};\n}\n",
                "java": "import java.util.*;\n\n// Candidate class provided with public fields: String name; List<String> skills;\nclass Solution {\n    public List<String> top_k_similar_candidates(\n        List<String> query_skills,\n        List<Candidate> candidates,\n        int k\n    ) {\n        // Write your solution here\n        return new ArrayList<>();\n    }\n}\n",
            },
            "sample_cases": [
                {
                    "input_args": [
                        ["Python", "SQL"],
                        [{"name": "B", "skills": ["python"]}, {"name": "A", "skills": ["Python", "sql"]}],
                        2,
                    ],
                    "expected": ["A", "B"],
                }
            ],
            "test_cases": [
                {
                    "input_args": [
                        ["Python", "SQL"],
                        [{"name": "B", "skills": ["python"]}, {"name": "A", "skills": ["Python", "sql"]}],
                        2,
                    ],
                    "expected": ["A", "B"],
                },
                {
                    "input_args": [
                        ["Go"],
                        [{"name": "Zoe", "skills": ["Rust"]}, {"name": "Amy", "skills": ["Java"]}],
                        2,
                    ],
                    "expected": ["Amy", "Zoe"],
                },
                {
                    "input_args": [
                        ["Python", "Docker", "ML"],
                        [
                            {"name": "C1", "skills": ["Python"]},
                            {"name": "C2", "skills": ["Python", "Docker"]},
                            {"name": "C3", "skills": ["Python", "Docker", "ML"]},
                        ],
                        2,
                    ],
                    "expected": ["C3", "C2"],
                },
            ],
            "expected_topics": ["Jaccard similarity", "multi-key sorting", "sets"],
        },
        {
            "difficulty_level": "Basic",
            "category": "AI / ML — Preprocessing",
            "topic_key": "ai_ml",
            "question_text": (
                "Implement `min_max_scale(values)` that normalizes a list of floats into `[0.0, 1.0]` using `(x - min) / (max - min)` rounded to 4 decimal places.\n"
                "If the list is empty return `[]`. If all values are equal (`max == min`), return a list of `0.0` of the same length."
            ),
            "function_name": "min_max_scale",
            "starter_code": "def min_max_scale(values: list) -> list:\n    # Return min-max scaled values rounded to 4 decimals\n    pass\n",
            "starter_codes": {
                "python": "def min_max_scale(values: list) -> list:\n    # Return min-max scaled values rounded to 4 decimals\n    pass\n",
                "c": "#include <stdlib.h>\n#include <math.h>\n\ndouble* min_max_scale(const double* values, int values_size, int* return_size) {\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <vector>\n#include <cmath>\n#include <algorithm>\n\nstd::vector<double> min_max_scale(const std::vector<double>& values) {\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public double[] min_max_scale(double[] values) {\n        return new double[values.length];\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[10.0, 20.0, 30.0]], "expected": [0.0, 0.5, 1.0]},
                {"input_args": [[5.0, 5.0]], "expected": [0.0, 0.0]},
            ],
            "test_cases": [
                {"input_args": [[10.0, 20.0, 30.0]], "expected": [0.0, 0.5, 1.0]},
                {"input_args": [[5.0, 5.0]], "expected": [0.0, 0.0]},
                {"input_args": [[]], "expected": []},
                {"input_args": [[-5.0, 0.0, 5.0, 15.0]], "expected": [0.0, 0.25, 0.5, 1.0]},
            ],
            "expected_topics": ["feature scaling", "edge cases", "normalization"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "AI / ML — Activations",
            "topic_key": "ai_ml",
            "question_text": (
                "Implement numerically stable `softmax_probs(logits)` that returns softmax probabilities rounded to 4 decimal places.\n"
                "Hint: subtract `max(logits)` before exponentiating to avoid overflow. Return `[]` for empty input."
            ),
            "function_name": "softmax_probs",
            "starter_code": "import math\n\ndef softmax_probs(logits: list) -> list:\n    # Use max-subtraction for numerical stability\n    pass\n",
            "starter_codes": {
                "python": "import math\n\ndef softmax_probs(logits: list) -> list:\n    # Use max-subtraction for numerical stability\n    pass\n",
                "c": "#include <stdlib.h>\n#include <math.h>\n\ndouble* softmax_probs(const double* logits, int logits_size, int* return_size) {\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <vector>\n#include <cmath>\n#include <algorithm>\n\nstd::vector<double> softmax_probs(const std::vector<double>& logits) {\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public double[] softmax_probs(double[] logits) {\n        return new double[logits.length];\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[0.0, 0.0]], "expected": [0.5, 0.5]},
                {"input_args": [[1.0, 2.0, 3.0]], "expected": [0.09, 0.2447, 0.6652]},
            ],
            "test_cases": [
                {"input_args": [[0.0, 0.0]], "expected": [0.5, 0.5]},
                {"input_args": [[1.0, 2.0, 3.0]], "expected": [0.09, 0.2447, 0.6652]},
                {"input_args": [[1000.0, 1000.0]], "expected": [0.5, 0.5]},
                {"input_args": [[]], "expected": []},
            ],
            "expected_topics": ["numerical stability", "exp overflow guard", "probability distribution"],
        },
        {
            "difficulty_level": "Basic",
            "category": "AI / ML — Time Series",
            "topic_key": "ai_ml",
            "question_text": (
                "Implement `moving_average(values, window)` returning the simple moving average of each contiguous subarray of length `window`, rounded to 4 decimal places.\n"
                "Return `[]` if `window <= 0` or `window > len(values)`."
            ),
            "function_name": "moving_average",
            "starter_code": "def moving_average(values: list, window: int) -> list:\n    # Use a sliding window sum for O(n) time\n    pass\n",
            "starter_codes": {
                "python": "def moving_average(values: list, window: int) -> list:\n    # Use a sliding window sum for O(n) time\n    pass\n",
                "c": "#include <stdlib.h>\n#include <math.h>\n\ndouble* moving_average(const double* values, int values_size, int window, int* return_size) {\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <vector>\n#include <cmath>\n\nstd::vector<double> moving_average(const std::vector<double>& values, int window) {\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public double[] moving_average(double[] values, int window) {\n        return new double[]{};\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[1.0, 2.0, 3.0, 4.0], 2], "expected": [1.5, 2.5, 3.5]},
                {"input_args": [[5.0, 10.0], 3], "expected": []},
            ],
            "test_cases": [
                {"input_args": [[1.0, 2.0, 3.0, 4.0], 2], "expected": [1.5, 2.5, 3.5]},
                {"input_args": [[5.0, 10.0], 3], "expected": []},
                {"input_args": [[2.0, 4.0, 6.0, 8.0, 10.0], 3], "expected": [4.0, 6.0, 8.0]},
                {"input_args": [[1.0, 2.0], 0], "expected": []},
            ],
            "expected_topics": ["sliding window", "O(n) running sum", "time series"],
        },
    ],

    # =========================================================================
    # CATEGORY 2: DATA STRUCTURES & ALGORITHMS (7 challenges)
    # =========================================================================
    "dsa": [
        {
            "difficulty_level": "Basic",
            "category": "DSA — Hash Map",
            "topic_key": "dsa",
            "question_text": (
                "Implement `two_sum_indices(nums, target)` that returns the 0-based indices `[i, j]` (`i < j`) of the two numbers adding up to `target`, or `[]` if no pair exists.\n"
                "Aim for O(n) time complexity using a hash map."
            ),
            "function_name": "two_sum_indices",
            "starter_code": "def two_sum_indices(nums: list, target: int) -> list:\n    # Write your O(n) solution here\n    pass\n",
            "starter_codes": {
                "python": "def two_sum_indices(nums: list, target: int) -> list:\n    # Write your O(n) solution here\n    pass\n",
                "c": "#include <stdlib.h>\n\nint* two_sum_indices(const int* nums, int nums_size, int target, int* return_size) {\n    // Allocate and return 2 indices [i, j], or set *return_size = 0 and return NULL\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <unordered_map>\n#include <vector>\n\nstd::vector<int> two_sum_indices(const std::vector<int>& nums, int target) {\n    // Write your O(n) solution here\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public int[] two_sum_indices(int[] nums, int target) {\n        // Write your O(n) solution here\n        return new int[]{};\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[2, 7, 11, 15], 9], "expected": [0, 1]},
                {"input_args": [[3, 2, 4], 6], "expected": [1, 2]},
            ],
            "test_cases": [
                {"input_args": [[2, 7, 11, 15], 9], "expected": [0, 1]},
                {"input_args": [[3, 2, 4], 6], "expected": [1, 2]},
                {"input_args": [[3, 3], 6], "expected": [0, 1]},
                {"input_args": [[1, 2, 3], 10], "expected": []},
            ],
            "expected_topics": ["hash map", "O(n) lookup", "edge cases"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "DSA — Stack",
            "topic_key": "dsa",
            "question_text": (
                "Implement `is_valid_brackets(s)` checking whether a string containing `'()'`, `'{}'`, `'[]'` brackets is balanced and properly nested.\n"
                "Return `True` if valid (including empty string `\"\"`), otherwise `False`."
            ),
            "function_name": "is_valid_brackets",
            "starter_code": "def is_valid_brackets(s: str) -> bool:\n    # Write your stack-based solution here\n    pass\n",
            "starter_codes": {
                "python": "def is_valid_brackets(s: str) -> bool:\n    # Write your stack-based solution here\n    pass\n",
                "c": "#include <stdbool.h>\n#include <stdlib.h>\n#include <string.h>\n\nbool is_valid_brackets(const char* s) {\n    // Write your stack-based solution here\n    return false;\n}\n",
                "cpp": "#include <stack>\n#include <string>\n\nbool is_valid_brackets(const std::string& s) {\n    // Write your stack-based solution here\n    return false;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public boolean is_valid_brackets(String s) {\n        // Write your stack-based solution here\n        return false;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": ["({[]})"], "expected": True},
                {"input_args": ["([)]"], "expected": False},
            ],
            "test_cases": [
                {"input_args": ["({[]})"], "expected": True},
                {"input_args": ["([)]"], "expected": False},
                {"input_args": [""], "expected": True},
                {"input_args": ["((("], "expected": False},
                {"input_args": ["()[]{}"], "expected": True},
            ],
            "expected_topics": ["stack", "pairing validation", "edge cases"],
        },
        {
            "difficulty_level": "Basic",
            "category": "DSA — Binary Search",
            "topic_key": "dsa",
            "question_text": (
                "Implement `binary_search_index(nums, target)` on a sorted ascending list of unique integers.\n"
                "Return the 0-based index of `target`, or `-1` if it is not present. Target O(log n) time and O(1) space."
            ),
            "function_name": "binary_search_index",
            "starter_code": "def binary_search_index(nums: list, target: int) -> int:\n    # Implement O(log n) binary search\n    pass\n",
            "starter_codes": {
                "python": "def binary_search_index(nums: list, target: int) -> int:\n    # Implement O(log n) binary search\n    pass\n",
                "c": "int binary_search_index(const int* nums, int nums_size, int target) {\n    return -1;\n}\n",
                "cpp": "#include <vector>\n\nint binary_search_index(const std::vector<int>& nums, int target) {\n    return -1;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public int binary_search_index(int[] nums, int target) {\n        return -1;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[-1, 0, 3, 5, 9, 12], 9], "expected": 4},
                {"input_args": [[-1, 0, 3, 5, 9, 12], 2], "expected": -1},
            ],
            "test_cases": [
                {"input_args": [[-1, 0, 3, 5, 9, 12], 9], "expected": 4},
                {"input_args": [[-1, 0, 3, 5, 9, 12], 2], "expected": -1},
                {"input_args": [[5], 5], "expected": 0},
                {"input_args": [[], 3], "expected": -1},
                {"input_args": [[1, 3, 5, 7], 1], "expected": 0},
            ],
            "expected_topics": ["binary search", "O(log n)", "boundary conditions"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "DSA — Dynamic Programming",
            "topic_key": "dsa",
            "question_text": (
                "Implement `max_subarray_sum(nums)` returning the largest sum of any non-empty contiguous subarray using Kadane's algorithm (O(n) time, O(1) space)."
            ),
            "function_name": "max_subarray_sum",
            "starter_code": "def max_subarray_sum(nums: list) -> int:\n    # Implement Kadane's algorithm\n    pass\n",
            "starter_codes": {
                "python": "def max_subarray_sum(nums: list) -> int:\n    # Implement Kadane's algorithm\n    pass\n",
                "c": "int max_subarray_sum(const int* nums, int nums_size) {\n    return 0;\n}\n",
                "cpp": "#include <vector>\n#include <algorithm>\n\nint max_subarray_sum(const std::vector<int>& nums) {\n    return 0;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public int max_subarray_sum(int[] nums) {\n        return 0;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], "expected": 6},
                {"input_args": [[-3, -1, -2]], "expected": -1},
            ],
            "test_cases": [
                {"input_args": [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], "expected": 6},
                {"input_args": [[-3, -1, -2]], "expected": -1},
                {"input_args": [[1]], "expected": 1},
                {"input_args": [[5, 4, -1, 7, 8]], "expected": 23},
            ],
            "expected_topics": ["Kadane's algorithm", "dynamic programming", "negative numbers"],
        },
        {
            "difficulty_level": "Basic",
            "category": "DSA — Dynamic Programming",
            "topic_key": "dsa",
            "question_text": (
                "Implement `climb_stairs(n)` returning the number of distinct ways to reach step `n` if you can climb 1 or 2 steps at a time.\n"
                "Assume `n >= 1` (`climb_stairs(1) == 1`, `climb_stairs(2) == 2`). Target O(n) time and O(1) space."
            ),
            "function_name": "climb_stairs",
            "starter_code": "def climb_stairs(n: int) -> int:\n    # Dynamic programming / Fibonacci recurrence\n    pass\n",
            "starter_codes": {
                "python": "def climb_stairs(n: int) -> int:\n    # Dynamic programming / Fibonacci recurrence\n    pass\n",
                "c": "int climb_stairs(int n) {\n    return 0;\n}\n",
                "cpp": "int climb_stairs(int n) {\n    return 0;\n}\n",
                "java": "class Solution {\n    public int climb_stairs(int n) {\n        return 0;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [2], "expected": 2},
                {"input_args": [5], "expected": 8},
            ],
            "test_cases": [
                {"input_args": [1], "expected": 1},
                {"input_args": [2], "expected": 2},
                {"input_args": [5], "expected": 8},
                {"input_args": [10], "expected": 89},
            ],
            "expected_topics": ["dynamic programming", "Fibonacci", "O(1) space"],
        },
        {
            "difficulty_level": "Basic",
            "category": "DSA — Math / Arrays",
            "topic_key": "dsa",
            "question_text": (
                "Implement `find_missing_number(nums)` given `n` distinct integers taken from the range `[0, n]`.\n"
                "Return the single missing number in O(n) time and O(1) extra space."
            ),
            "function_name": "find_missing_number",
            "starter_code": "def find_missing_number(nums: list) -> int:\n    # Use Gauss sum formula or XOR\n    pass\n",
            "starter_codes": {
                "python": "def find_missing_number(nums: list) -> int:\n    # Use Gauss sum formula or XOR\n    pass\n",
                "c": "int find_missing_number(const int* nums, int nums_size) {\n    return 0;\n}\n",
                "cpp": "#include <vector>\n\nint find_missing_number(const std::vector<int>& nums) {\n    return 0;\n}\n",
                "java": "class Solution {\n    public int find_missing_number(int[] nums) {\n        return 0;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[3, 0, 1]], "expected": 2},
                {"input_args": [[0, 1]], "expected": 2},
            ],
            "test_cases": [
                {"input_args": [[3, 0, 1]], "expected": 2},
                {"input_args": [[0, 1]], "expected": 2},
                {"input_args": [[9, 6, 4, 2, 3, 5, 7, 0, 1]], "expected": 8},
                {"input_args": [[1]], "expected": 0},
            ],
            "expected_topics": ["Gauss sum", "XOR", "O(1) space"],
        },
        {
            "difficulty_level": "Advanced",
            "category": "DSA — Sliding Window",
            "topic_key": "dsa",
            "question_text": (
                "Implement `longest_unique_substring(s)` returning the length of the longest substring of `s` without repeating characters.\n"
                "Aim for O(n) time using a sliding window and hash map / last-seen index array."
            ),
            "function_name": "longest_unique_substring",
            "starter_code": "def longest_unique_substring(s: str) -> int:\n    # Sliding window with last-seen map\n    pass\n",
            "starter_codes": {
                "python": "def longest_unique_substring(s: str) -> int:\n    # Sliding window with last-seen map\n    pass\n",
                "c": "#include <string.h>\n\nint longest_unique_substring(const char* s) {\n    return 0;\n}\n",
                "cpp": "#include <string>\n#include <unordered_map>\n#include <algorithm>\n\nint longest_unique_substring(const std::string& s) {\n    return 0;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public int longest_unique_substring(String s) {\n        return 0;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": ["abcabcbb"], "expected": 3},
                {"input_args": ["bbbbb"], "expected": 1},
            ],
            "test_cases": [
                {"input_args": ["abcabcbb"], "expected": 3},
                {"input_args": ["bbbbb"], "expected": 1},
                {"input_args": ["pwwkew"], "expected": 3},
                {"input_args": [""], "expected": 0},
                {"input_args": ["dvdf"], "expected": 3},
            ],
            "expected_topics": ["sliding window", "hash map", "two pointers"],
        },
    ],

    # =========================================================================
    # CATEGORY 3: BACKEND / SYSTEM DESIGN (4 challenges)
    # =========================================================================
    "backend": [
        {
            "difficulty_level": "Advanced",
            "category": "Backend — Rate Limiting",
            "topic_key": "backend",
            "question_text": (
                "Implement `allow_requests(timestamps, max_calls, window)` simulating a sliding-window rate limiter.\n"
                "Given a non-decreasing list of integer timestamps (in seconds), return a list of booleans (`True` if allowed, `False` if throttled).\n"
                "A request at time `t` is allowed if strictly fewer than `max_calls` *previously allowed* requests occurred within `(t - window, t]`."
            ),
            "function_name": "allow_requests",
            "starter_code": "from collections import deque\n\ndef allow_requests(timestamps: list, max_calls: int, window: int) -> list:\n    # Track accepted timestamps in a sliding window\n    pass\n",
            "starter_codes": {
                "python": "from collections import deque\n\ndef allow_requests(timestamps: list, max_calls: int, window: int) -> list:\n    # Track accepted timestamps in a sliding window\n    pass\n",
                "c": "#include <stdbool.h>\n#include <stdlib.h>\n\nbool* allow_requests(const int* timestamps, int timestamps_size, int max_calls, int window, int* return_size) {\n    // Allocate bool array of length timestamps_size and set *return_size\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <deque>\n#include <vector>\n\nstd::vector<bool> allow_requests(const std::vector<int>& timestamps, int max_calls, int window) {\n    // Track accepted timestamps in a sliding window\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public boolean[] allow_requests(int[] timestamps, int max_calls, int window) {\n        // Track accepted timestamps in a sliding window\n        return new boolean[timestamps.length];\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[1, 2, 3, 4, 12], 2, 10], "expected": [True, True, False, False, True]},
            ],
            "test_cases": [
                {"input_args": [[1, 2, 3, 4, 12], 2, 10], "expected": [True, True, False, False, True]},
                {"input_args": [[1, 1, 1], 2, 5], "expected": [True, True, False]},
                {"input_args": [[0, 5, 10], 1, 5], "expected": [True, True, True]},
                {"input_args": [[], 3, 10], "expected": []},
            ],
            "expected_topics": ["deque", "sliding window", "rate limiter"],
        },
        {
            "difficulty_level": "Basic",
            "category": "Backend — Resilience",
            "topic_key": "backend",
            "question_text": (
                "Implement `compute_backoff_delays(retries, base_ms, max_ms)` returning the list of exponential backoff wait times (in ms) for `retries` retry attempts.\n"
                "For attempt `i` (`0 <= i < retries`), delay is `min(base_ms * (2 ** i), max_ms)`. Return `[]` if `retries <= 0`."
            ),
            "function_name": "compute_backoff_delays",
            "starter_code": "def compute_backoff_delays(retries: int, base_ms: int, max_ms: int) -> list:\n    # Return capped exponential backoff delays\n    pass\n",
            "starter_codes": {
                "python": "def compute_backoff_delays(retries: int, base_ms: int, max_ms: int) -> list:\n    # Return capped exponential backoff delays\n    pass\n",
                "c": "#include <stdlib.h>\n\nint* compute_backoff_delays(int retries, int base_ms, int max_ms, int* return_size) {\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <vector>\n#include <algorithm>\n\nstd::vector<int> compute_backoff_delays(int retries, int base_ms, int max_ms) {\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public int[] compute_backoff_delays(int retries, int base_ms, int max_ms) {\n        return new int[]{};\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [4, 100, 500], "expected": [100, 200, 400, 500]},
                {"input_args": [0, 100, 500], "expected": []},
            ],
            "test_cases": [
                {"input_args": [4, 100, 500], "expected": [100, 200, 400, 500]},
                {"input_args": [0, 100, 500], "expected": []},
                {"input_args": [3, 250, 1000], "expected": [250, 500, 1000]},
                {"input_args": [5, 50, 120], "expected": [50, 100, 120, 120, 120]},
            ],
            "expected_topics": ["exponential backoff", "retry cap", "overflow safety"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Backend — Observability",
            "topic_key": "backend",
            "question_text": (
                "Implement `count_status_buckets(codes)` given a list of HTTP status codes.\n"
                "Return a 4-element integer list `[c2xx, c3xx, c4xx, c5xx]` counting responses in `[200,299]`, `[300,399]`, `[400,499]`, and `[500,599]` respectively (ignore codes outside these ranges)."
            ),
            "function_name": "count_status_buckets",
            "starter_code": "def count_status_buckets(codes: list) -> list:\n    # Return [2xx, 3xx, 4xx, 5xx] counts\n    pass\n",
            "starter_codes": {
                "python": "def count_status_buckets(codes: list) -> list:\n    # Return [2xx, 3xx, 4xx, 5xx] counts\n    pass\n",
                "c": "#include <stdlib.h>\n\nint* count_status_buckets(const int* codes, int codes_size, int* return_size) {\n    *return_size = 4;\n    int* res = (int*)calloc(4, sizeof(int));\n    return res;\n}\n",
                "cpp": "#include <vector>\n\nstd::vector<int> count_status_buckets(const std::vector<int>& codes) {\n    return {0, 0, 0, 0};\n}\n",
                "java": "class Solution {\n    public int[] count_status_buckets(int[] codes) {\n        return new int[]{0, 0, 0, 0};\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[200, 201, 302, 404, 500, 503]], "expected": [2, 1, 1, 2]},
                {"input_args": [[100, 600]], "expected": [0, 0, 0, 0]},
            ],
            "test_cases": [
                {"input_args": [[200, 201, 302, 404, 500, 503]], "expected": [2, 1, 1, 2]},
                {"input_args": [[100, 600]], "expected": [0, 0, 0, 0]},
                {"input_args": [[]], "expected": [0, 0, 0, 0]},
                {"input_args": [[200, 299, 300, 399, 400, 499, 500, 599]], "expected": [2, 2, 2, 2]},
            ],
            "expected_topics": ["HTTP status classes", "bucketing", "boundary checks"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Backend — API Design",
            "topic_key": "backend",
            "question_text": (
                "Implement `slugify_endpoint(title)` that converts a title string into a clean URL slug:\n"
                "1. Lowercase all letters.\n"
                "2. Keep only ASCII letters (`a-z`) and digits (`0-9`); collapse any contiguous run of non-alphanumeric characters into a single hyphen `'-'`.\n"
                "3. Strip leading and trailing hyphens."
            ),
            "function_name": "slugify_endpoint",
            "starter_code": "import re\n\ndef slugify_endpoint(title: str) -> str:\n    # Convert title to URL-safe slug\n    pass\n",
            "starter_codes": {
                "python": "import re\n\ndef slugify_endpoint(title: str) -> str:\n    # Convert title to URL-safe slug\n    pass\n",
                "c": "#include <ctype.h>\n#include <stdlib.h>\n#include <string.h>\n\nchar* slugify_endpoint(const char* title) {\n    // Allocate and return null-terminated slug string\n    return NULL;\n}\n",
                "cpp": "#include <cctype>\n#include <string>\n\nstd::string slugify_endpoint(const std::string& title) {\n    return \"\";\n}\n",
                "java": "class Solution {\n    public String slugify_endpoint(String title) {\n        return \"\";\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": ["Hello, World! 2026"], "expected": "hello-world-2026"},
                {"input_args": ["  API -- v2 / Users  "], "expected": "api-v2-users"},
            ],
            "test_cases": [
                {"input_args": ["Hello, World! 2026"], "expected": "hello-world-2026"},
                {"input_args": ["  API -- v2 / Users  "], "expected": "api-v2-users"},
                {"input_args": ["***"], "expected": ""},
                {"input_args": ["AI_ML Engineer (Senior)"], "expected": "ai-ml-engineer-senior"},
            ],
            "expected_topics": ["string normalization", "regex", "edge cases"],
        },
    ],

    # =========================================================================
    # CATEGORY 4: STRINGS & ARRAYS (4 challenges)
    # =========================================================================
    "strings_arrays": [
        {
            "difficulty_level": "Basic",
            "category": "Strings & Arrays — Two Pointers",
            "topic_key": "strings_arrays",
            "question_text": (
                "Implement `is_palindrome_clean(s)` returning `True` if `s` is a palindrome after keeping only alphanumeric characters and converting them to lowercase (empty string is a palindrome)."
            ),
            "function_name": "is_palindrome_clean",
            "starter_code": "def is_palindrome_clean(s: str) -> bool:\n    # Use two pointers from both ends\n    pass\n",
            "starter_codes": {
                "python": "def is_palindrome_clean(s: str) -> bool:\n    # Use two pointers from both ends\n    pass\n",
                "c": "#include <ctype.h>\n#include <stdbool.h>\n#include <string.h>\n\nbool is_palindrome_clean(const char* s) {\n    return false;\n}\n",
                "cpp": "#include <cctype>\n#include <string>\n\nbool is_palindrome_clean(const std::string& s) {\n    return false;\n}\n",
                "java": "class Solution {\n    public boolean is_palindrome_clean(String s) {\n        return false;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": ["A man, a plan, a canal: Panama"], "expected": True},
                {"input_args": ["race a car"], "expected": False},
            ],
            "test_cases": [
                {"input_args": ["A man, a plan, a canal: Panama"], "expected": True},
                {"input_args": ["race a car"], "expected": False},
                {"input_args": [""], "expected": True},
                {"input_args": ["0P"], "expected": False},
                {"input_args": ["Able was I ere I saw Elba"], "expected": True},
            ],
            "expected_topics": ["two pointers", "ASCII filtering", "case folding"],
        },
        {
            "difficulty_level": "Basic",
            "category": "Strings & Arrays — Frequency Map",
            "topic_key": "strings_arrays",
            "question_text": (
                "Implement `first_unique_char_index(s)` returning the 0-based index of the first non-repeating character in `s`, or `-1` if every character repeats or the string is empty."
            ),
            "function_name": "first_unique_char_index",
            "starter_code": "from collections import Counter\n\ndef first_unique_char_index(s: str) -> int:\n    # Count frequencies then find first index with count 1\n    pass\n",
            "starter_codes": {
                "python": "from collections import Counter\n\ndef first_unique_char_index(s: str) -> int:\n    # Count frequencies then find first index with count 1\n    pass\n",
                "c": "#include <string.h>\n\nint first_unique_char_index(const char* s) {\n    return -1;\n}\n",
                "cpp": "#include <string>\n#include <unordered_map>\n\nint first_unique_char_index(const std::string& s) {\n    return -1;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public int first_unique_char_index(String s) {\n        return -1;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": ["leetcode"], "expected": 0},
                {"input_args": ["aabb"], "expected": -1},
            ],
            "test_cases": [
                {"input_args": ["leetcode"], "expected": 0},
                {"input_args": ["aabb"], "expected": -1},
                {"input_args": ["loveleetcode"], "expected": 2},
                {"input_args": [""], "expected": -1},
            ],
            "expected_topics": ["frequency counting", "two-pass O(n)", "edge cases"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Strings & Arrays — Rotation",
            "topic_key": "strings_arrays",
            "question_text": (
                "Implement `rotate_array_right(nums, k)` returning a new list obtained by rotating `nums` to the right by `k` steps (`k >= 0`).\n"
                "Handle `k >= len(nums)` using modulo and return `[]` for empty input."
            ),
            "function_name": "rotate_array_right",
            "starter_code": "def rotate_array_right(nums: list, k: int) -> list:\n    # Handle k modulo len(nums)\n    pass\n",
            "starter_codes": {
                "python": "def rotate_array_right(nums: list, k: int) -> list:\n    # Handle k modulo len(nums)\n    pass\n",
                "c": "#include <stdlib.h>\n\nint* rotate_array_right(const int* nums, int nums_size, int k, int* return_size) {\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <vector>\n\nstd::vector<int> rotate_array_right(const std::vector<int>& nums, int k) {\n    return {};\n}\n",
                "java": "class Solution {\n    public int[] rotate_array_right(int[] nums, int k) {\n        return new int[nums.length];\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[1, 2, 3, 4, 5], 2], "expected": [4, 5, 1, 2, 3]},
                {"input_args": [[1, 2], 5], "expected": [2, 1]},
            ],
            "test_cases": [
                {"input_args": [[1, 2, 3, 4, 5], 2], "expected": [4, 5, 1, 2, 3]},
                {"input_args": [[1, 2], 5], "expected": [2, 1]},
                {"input_args": [[], 3], "expected": []},
                {"input_args": [[10, 20, 30], 0], "expected": [10, 20, 30]},
            ],
            "expected_topics": ["modulo indexing", "array reversal", "edge cases"],
        },
        {
            "difficulty_level": "Basic",
            "category": "Strings & Arrays — Deduplication",
            "topic_key": "strings_arrays",
            "question_text": (
                "Implement `remove_duplicates_sorted(nums)` returning a new list containing the unique elements from the sorted ascending integer list `nums` in order."
            ),
            "function_name": "remove_duplicates_sorted",
            "starter_code": "def remove_duplicates_sorted(nums: list) -> list:\n    # Deduplicate sorted array in O(n)\n    pass\n",
            "starter_codes": {
                "python": "def remove_duplicates_sorted(nums: list) -> list:\n    # Deduplicate sorted array in O(n)\n    pass\n",
                "c": "#include <stdlib.h>\n\nint* remove_duplicates_sorted(const int* nums, int nums_size, int* return_size) {\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <vector>\n\nstd::vector<int> remove_duplicates_sorted(const std::vector<int>& nums) {\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public int[] remove_duplicates_sorted(int[] nums) {\n        return new int[]{};\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[1, 1, 2, 3, 3, 3]], "expected": [1, 2, 3]},
                {"input_args": [[]], "expected": []},
            ],
            "test_cases": [
                {"input_args": [[1, 1, 2, 3, 3, 3]], "expected": [1, 2, 3]},
                {"input_args": [[]], "expected": []},
                {"input_args": [[5, 5, 5]], "expected": [5]},
                {"input_args": [[-2, -2, 0, 1, 4, 4]], "expected": [-2, 0, 1, 4]},
            ],
            "expected_topics": ["two pointers", "sorted array", "O(n) scan"],
        },
    ],
}
