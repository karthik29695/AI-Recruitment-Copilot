import sys
import os
from unittest.mock import patch

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.core.config import settings
from app.core.rate_limiter import SlidingWindowRateLimiter, _is_ai_route
from app.services import llm_matcher


def test_sliding_window_limiter():
    limiter = SlidingWindowRateLimiter()
    for i in range(3):
        allowed, remaining, retry_after = limiter.check("ai:client1:/analysis", max_calls=3, window_seconds=60)
        assert allowed is True
        assert remaining == 2 - i
        assert retry_after == 0

    # 4th call within 60s must be blocked
    allowed, remaining, retry_after = limiter.check("ai:client1:/analysis", max_calls=3, window_seconds=60)
    assert allowed is False
    assert remaining == 0
    assert retry_after >= 1

    # Different client/bucket stays unaffected
    allowed_other, _, _ = limiter.check("ai:client2:/analysis", max_calls=3, window_seconds=60)
    assert allowed_other is True
    print("[OK] SlidingWindowRateLimiter burst blocking & bucket isolation verified")


def test_ai_route_detection():
    assert _is_ai_route("/api/v1/recruiter/jobs/4/candidates/6/analysis") is True
    assert _is_ai_route("/api/v1/recruiter/jobs/4/evaluate") is True
    assert _is_ai_route("/api/v1/hr/upload_jd") is True
    assert _is_ai_route("/api/v1/candidate/jobs/4/apply") is True
    assert _is_ai_route("/api/v1/recruiter/jobs") is False
    assert _is_ai_route("/api/v1/hr/analytics") is False
    print("[OK] AI-heavy route classification verified")


def test_llm_dedup_cache_and_quota():
    orig_gemini_key = settings.GEMINI_API_KEY
    orig_azure_key = settings.AZURE_OPENAI_API_KEY
    orig_azure_ep = settings.AZURE_OPENAI_ENDPOINT
    orig_per_min = settings.LLM_MAX_CALLS_PER_MIN
    orig_per_hr = settings.LLM_MAX_CALLS_PER_HOUR
    orig_ttl = settings.LLM_CACHE_TTL_SECONDS
    orig_enabled = settings.RATE_LIMIT_ENABLED

    try:
        settings.AZURE_OPENAI_API_KEY = ""
        settings.AZURE_OPENAI_ENDPOINT = ""
        settings.GEMINI_API_KEY = "AIzaDummyRateLimitTestKey12345"
        settings.RATE_LIMIT_ENABLED = True
        settings.LLM_MAX_CALLS_PER_MIN = 3
        settings.LLM_MAX_CALLS_PER_HOUR = 50
        settings.LLM_CACHE_TTL_SECONDS = 300
        llm_matcher.reset_llm_guards()

        live_calls = 0

        def fake_gemini(sys_p, usr_p):
            nonlocal live_calls
            live_calls += 1
            return {"skill_match_percent": 90.0, "experience_match_percent": 80.0}

        with patch.object(llm_matcher, "invoke_gemini_json", side_effect=fake_gemini):
            # 1. Identical prompt repeated 8 times -> only 1 live LLM call
            for _ in range(8):
                out = llm_matcher.invoke_llm_json("sys", "same-candidate-job-prompt")
                assert out is not None and out[1] == "google_gemini"
            assert live_calls == 1, f"Expected 1 cached live call, got {live_calls}"
            print("[OK] LLM prompt deduplication cache prevented duplicate token burn (8 calls -> 1 API call)")

            # 2. Distinct prompts exceeding LLM_MAX_CALLS_PER_MIN=3 -> capped cleanly at 3 total live calls
            r2 = llm_matcher.invoke_llm_json("sys", "unique-prompt-2")
            r3 = llm_matcher.invoke_llm_json("sys", "unique-prompt-3")
            r4 = llm_matcher.invoke_llm_json("sys", "unique-prompt-4")  # 4th exceeds cap=3 -> None fallback
            assert r2 is not None and r3 is not None
            assert r4 is None
            assert live_calls == 3, f"Expected cap at 3 live calls, got {live_calls}"
            print("[OK] LLM sliding-window quota capped calls at 3/min and returned local fallback None cleanly")
    finally:
        settings.GEMINI_API_KEY = orig_gemini_key
        settings.AZURE_OPENAI_API_KEY = orig_azure_key
        settings.AZURE_OPENAI_ENDPOINT = orig_azure_ep
        settings.LLM_MAX_CALLS_PER_MIN = orig_per_min
        settings.LLM_MAX_CALLS_PER_HOUR = orig_per_hr
        settings.LLM_CACHE_TTL_SECONDS = orig_ttl
        settings.RATE_LIMIT_ENABLED = orig_enabled
        llm_matcher.reset_llm_guards()


if __name__ == "__main__":
    test_sliding_window_limiter()
    test_ai_route_detection()
    test_llm_dedup_cache_and_quota()
    print("\n*** ALL RATE LIMITER & LLM TOKEN PROTECTION TESTS PASSED! ***\n")
