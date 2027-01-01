"""Reference Python solutions for all 21 built-in coding challenges (used only by tests)."""

REFERENCE_SOLUTIONS = {
    "compute_f1_score": (
        "def compute_f1_score(tp, fp, fn):\n"
        "    if tp + fp == 0 or tp + fn == 0: return 0.0\n"
        "    p = tp / (tp + fp); r = tp / (tp + fn)\n"
        "    return round(2 * p * r / (p + r), 4) if p + r > 0 else 0.0\n"
    ),
    "cosine_similarity": (
        "import math\n"
        "def cosine_similarity(a, b):\n"
        "    if not a or len(a) != len(b): return 0.0\n"
        "    dot = sum(x * y for x, y in zip(a, b))\n"
        "    na = math.sqrt(sum(x * x for x in a)); nb = math.sqrt(sum(y * y for y in b))\n"
        "    return round(dot / (na * nb), 4) if na and nb else 0.0\n"
    ),
    "top_k_similar_candidates": (
        "def top_k_similar_candidates(query_skills, candidates, k):\n"
        "    q = {s.lower() for s in query_skills}\n"
        "    scored = []\n"
        "    for c in candidates:\n"
        "        b = {s.lower() for s in c['skills']}\n"
        "        u = q | b\n"
        "        score = (len(q & b) / len(u)) if u else 0.0\n"
        "        scored.append((-score, c['name']))\n"
        "    scored.sort()\n"
        "    return [name for _, name in scored[:k]]\n"
    ),
    "min_max_scale": (
        "def min_max_scale(values):\n"
        "    if not values: return []\n"
        "    lo, hi = min(values), max(values)\n"
        "    if hi == lo: return [0.0] * len(values)\n"
        "    return [round((x - lo) / (hi - lo), 4) for x in values]\n"
    ),
    "softmax_probs": (
        "import math\n"
        "def softmax_probs(logits):\n"
        "    if not logits: return []\n"
        "    m = max(logits)\n"
        "    ex = [math.exp(x - m) for x in logits]\n"
        "    s = sum(ex)\n"
        "    return [round(v / s, 4) for v in ex]\n"
    ),
    "moving_average": (
        "def moving_average(values, window):\n"
        "    if window <= 0 or window > len(values): return []\n"
        "    cur = sum(values[:window])\n"
        "    out = [round(cur / window, 4)]\n"
        "    for i in range(window, len(values)):\n"
        "        cur += values[i] - values[i - window]\n"
        "        out.append(round(cur / window, 4))\n"
        "    return out\n"
    ),
    "two_sum_indices": (
        "def two_sum_indices(nums, target):\n"
        "    seen = {}\n"
        "    for i, x in enumerate(nums):\n"
        "        if target - x in seen: return [seen[target - x], i]\n"
        "        seen[x] = i\n"
        "    return []\n"
    ),
    "is_valid_brackets": (
        "def is_valid_brackets(s):\n"
        "    pairs = {')': '(', '}': '{', ']': '['}\n"
        "    st = []\n"
        "    for ch in s:\n"
        "        if ch in '({[': st.append(ch)\n"
        "        elif ch in pairs:\n"
        "            if not st or st.pop() != pairs[ch]: return False\n"
        "    return len(st) == 0\n"
    ),
    "binary_search_index": (
        "def binary_search_index(nums, target):\n"
        "    l, r = 0, len(nums) - 1\n"
        "    while l <= r:\n"
        "        m = (l + r) // 2\n"
        "        if nums[m] == target: return m\n"
        "        if nums[m] < target: l = m + 1\n"
        "        else: r = m - 1\n"
        "    return -1\n"
    ),
    "max_subarray_sum": (
        "def max_subarray_sum(nums):\n"
        "    best = cur = nums[0]\n"
        "    for x in nums[1:]:\n"
        "        cur = max(x, cur + x)\n"
        "        best = max(best, cur)\n"
        "    return best\n"
    ),
    "climb_stairs": (
        "def climb_stairs(n):\n"
        "    if n <= 2: return n\n"
        "    a, b = 1, 2\n"
        "    for _ in range(3, n + 1): a, b = b, a + b\n"
        "    return b\n"
    ),
    "find_missing_number": (
        "def find_missing_number(nums):\n"
        "    n = len(nums)\n"
        "    return n * (n + 1) // 2 - sum(nums)\n"
    ),
    "longest_unique_substring": (
        "def longest_unique_substring(s):\n"
        "    seen = {}; l = best = 0\n"
        "    for r, ch in enumerate(s):\n"
        "        if ch in seen and seen[ch] >= l: l = seen[ch] + 1\n"
        "        seen[ch] = r\n"
        "        best = max(best, r - l + 1)\n"
        "    return best\n"
    ),
    "allow_requests": (
        "from collections import deque\n"
        "def allow_requests(timestamps, max_calls, window):\n"
        "    q = deque(); out = []\n"
        "    for t in timestamps:\n"
        "        while q and q[0] <= t - window: q.popleft()\n"
        "        if len(q) < max_calls: q.append(t); out.append(True)\n"
        "        else: out.append(False)\n"
        "    return out\n"
    ),
    "compute_backoff_delays": (
        "def compute_backoff_delays(retries, base_ms, max_ms):\n"
        "    return [min(base_ms * (2 ** i), max_ms) for i in range(max(0, retries))]\n"
    ),
    "count_status_buckets": (
        "def count_status_buckets(codes):\n"
        "    out = [0, 0, 0, 0]\n"
        "    for c in codes:\n"
        "        if 200 <= c <= 299: out[0] += 1\n"
        "        elif 300 <= c <= 399: out[1] += 1\n"
        "        elif 400 <= c <= 499: out[2] += 1\n"
        "        elif 500 <= c <= 599: out[3] += 1\n"
        "    return out\n"
    ),
    "slugify_endpoint": (
        "import re\n"
        "def slugify_endpoint(title):\n"
        "    return re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')\n"
    ),
    "is_palindrome_clean": (
        "def is_palindrome_clean(s):\n"
        "    t = ''.join(c.lower() for c in s if c.isalnum())\n"
        "    return t == t[::-1]\n"
    ),
    "first_unique_char_index": (
        "from collections import Counter\n"
        "def first_unique_char_index(s):\n"
        "    cnt = Counter(s)\n"
        "    for i, ch in enumerate(s):\n"
        "        if cnt[ch] == 1: return i\n"
        "    return -1\n"
    ),
    "rotate_array_right": (
        "def rotate_array_right(nums, k):\n"
        "    if not nums: return []\n"
        "    k %= len(nums)\n"
        "    return nums[-k:] + nums[:-k] if k else list(nums)\n"
    ),
    "remove_duplicates_sorted": (
        "def remove_duplicates_sorted(nums):\n"
        "    out = []\n"
        "    for x in nums:\n"
        "        if not out or out[-1] != x: out.append(x)\n"
        "    return out\n"
    ),
}
