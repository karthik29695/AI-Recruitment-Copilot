"""
Milestone 2 Benchmark & Integration Test Suite:
1. Verifies FAISS (`faiss-cpu`) + `all-MiniLM-L6-v2` embedding & vector search
2. Verifies LLM evaluation fallback chain: Azure OpenAI -> Google AI Studio (Gemini) -> Local FAISS+Ontology
3. Verifies Candidate Ranking Engine (`rank_candidates_for_job`)
4. Evaluates 32 labeled Candidate-JD test cases and asserts >= 85% matching accuracy
5. Verifies 100% SkillGapReport & structured Learning Recommendation persistence in SQLite
"""

import os
import sys
import json
from unittest.mock import patch

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.db.session import SessionLocal
from app.db.init_db import init_db
from app.models import Job, Candidate, CandidateMatch, SkillGapReport
from app.services.matching_engine import (
    evaluate_candidate_match,
    rank_candidates_for_job,
    persist_match_and_skill_gap,
)
from app.services.vector_store import vector_store, build_job_embedding_text, build_candidate_embedding_text
from app.services import llm_matcher


# 32 labeled evaluation cases across 4 hiring tiers:
#   - "Highly Recommended" (8 cases)
#   - "Recommended"        (8 cases)
#   - "Consider with Training" (8 cases)
#   - "Underqualified"     (8 cases)
EVALUATION_CASES = [
    # --- Tier 1: Highly Recommended (8 cases) ---
    {
        "id": 1,
        "job": {"job_title": "Backend Python Engineer", "department": "Platform", "required_skills": "Python, FastAPI, PostgreSQL, Docker, DSA", "experience_required": "2+ years", "job_description": "Build scalable async REST APIs and microservices."},
        "cand": {"name": "C01", "skills": "Python, FastAPI, Postgres, Docker, Data Structures and Algorithms, Git", "experience": "3 years", "education": "B.Tech CS", "projects": '[{"title":"Async Queue"}]', "certifications": "AWS Certified Developer"},
        "expected": "Highly Recommended",
    },
    {
        "id": 2,
        "job": {"job_title": "Senior Machine Learning Engineer", "department": "AI", "required_skills": "Python, PyTorch, TensorFlow, MLOps, Kubernetes, SQL", "experience_required": "4+ years", "job_description": "Train and deploy deep learning models on Kubernetes."},
        "cand": {"name": "C02", "skills": "Python, PyTorch, TensorFlow, MLOps, K8s, SQL, Docker", "experience": "5 years", "education": "M.Tech AI", "projects": '[{"title":"LLM Inference"}]', "certifications": "CKAD"},
        "expected": "Highly Recommended",
    },
    {
        "id": 3,
        "job": {"job_title": "Generative AI Engineer", "department": "AI Labs", "required_skills": "Python, LLM, RAG, LangChain, Vector Databases, FastAPI", "experience_required": "1+ years", "job_description": "Design retrieval augmented generation systems with LLMs."},
        "cand": {"name": "C03", "skills": "Python, Large Language Models, Retrieval Augmented Generation, LangChain, FAISS, FastAPI", "experience": "2 years", "education": "B.Tech AI", "projects": '[{"title":"JurisAI RAG Analyzer"}]', "certifications": "OCI AI Foundations"},
        "expected": "Highly Recommended",
    },
    {
        "id": 4,
        "job": {"job_title": "Full Stack Software Engineer", "department": "Product", "required_skills": "React, TypeScript, Node.js, PostgreSQL, Docker", "experience_required": "3+ years", "job_description": "Develop modern web applications using React and Node."},
        "cand": {"name": "C04", "skills": "React.js, TypeScript, NodeJS, PostgreSQL, Docker, Tailwind CSS", "experience": "4 years", "education": "B.E. CS", "projects": '[{"title":"SaaS Portal"}]', "certifications": ""},
        "expected": "Highly Recommended",
    },
    {
        "id": 5,
        "job": {"job_title": "Computer Vision Engineer", "department": "Robotics", "required_skills": "Python, Computer Vision, OpenCV, PyTorch, FastAPI", "experience_required": "1+ years", "job_description": "Real-time object and behavior detection using YOLO and OpenCV."},
        "cand": {"name": "C05", "skills": "Python, CV, OpenCV, PyTorch, FastAPI, WebSockets", "experience": "2 years", "education": "B.Tech ECE", "projects": '[{"title":"YOLOv8 Surveillance Platform"}]', "certifications": ""},
        "expected": "Highly Recommended",
    },
    {
        "id": 6,
        "job": {"job_title": "Cloud DevOps Engineer", "department": "Infra", "required_skills": "AWS, Docker, Kubernetes, Terraform, CI/CD, Linux", "experience_required": "3+ years", "job_description": "Automate cloud infrastructure with Terraform and K8s."},
        "cand": {"name": "C06", "skills": "Amazon Web Services, Docker, K8s, Terraform, Continuous Integration, Linux", "experience": "4 years", "education": "B.Tech IT", "projects": '[{"title":"EKS GitOps"}]', "certifications": "CKA"},
        "expected": "Highly Recommended",
    },
    {
        "id": 7,
        "job": {"job_title": "Junior SDE Intern", "department": "Engineering", "required_skills": "Python, DSA, SQL, Git", "experience_required": "0 years", "job_description": "Entry level software engineering internship."},
        "cand": {"name": "C07", "skills": "Python, Data Structures & Algorithms, SQL, GitHub, FastAPI", "experience": "6 months", "education": "B.Tech CSE", "projects": '[{"title":"LytQueue"}]', "certifications": "NPTEL DSA"},
        "expected": "Highly Recommended",
    },
    {
        "id": 8,
        "job": {"job_title": "Java Microservices Developer", "department": "Enterprise", "required_skills": "Java, Spring Boot, Microservices, PostgreSQL, Kafka, Docker", "experience_required": "4+ years", "job_description": "Build event-driven Spring Boot microservices."},
        "cand": {"name": "C08", "skills": "Core Java, SpringBoot, Microservices Architecture, PostgreSQL, Apache Kafka, Docker", "experience": "5 years", "education": "M.S. CS", "projects": '[{"title":"Payment Ledger"}]', "certifications": ""},
        "expected": "Highly Recommended",
    },

    # --- Tier 2: Recommended (8 cases) ---
    {
        "id": 9,
        "job": {"job_title": "Backend Python Engineer", "department": "Platform", "required_skills": "Python, FastAPI, PostgreSQL, Docker, Kubernetes", "experience_required": "3+ years", "job_description": "Build Python microservices deployed in Kubernetes."},
        "cand": {"name": "C09", "skills": "Python, FastAPI, PostgreSQL, Docker, Git", "experience": "3 years", "education": "B.Tech CS", "projects": '[{"title":"API Gateway"}]', "certifications": ""},
        "expected": "Recommended",
    },
    {
        "id": 10,
        "job": {"job_title": "Data Engineer", "department": "Data", "required_skills": "Python, SQL, Apache Kafka, AWS, Snowflake", "experience_required": "3+ years", "job_description": "Build streaming ETL pipelines on AWS and Snowflake."},
        "cand": {"name": "C10", "skills": "Python, SQL, Kafka, AWS, PostgreSQL", "experience": "3 years", "education": "B.E.", "projects": '[{"title":"ETL Pipeline"}]', "certifications": ""},
        "expected": "Recommended",
    },
    {
        "id": 11,
        "job": {"job_title": "Frontend React Engineer", "department": "Web", "required_skills": "React, TypeScript, Tailwind CSS, GraphQL, Jest", "experience_required": "2+ years", "job_description": "Create responsive UIs with React and TypeScript."},
        "cand": {"name": "C11", "skills": "React, TypeScript, Tailwind CSS, RESTful APIs, JavaScript", "experience": "2.5 years", "education": "B.Tech", "projects": '[{"title":"Dashboard UI"}]', "certifications": ""},
        "expected": "Recommended",
    },
    {
        "id": 12,
        "job": {"job_title": "MLOps Engineer", "department": "AI Infra", "required_skills": "Python, Docker, Kubernetes, AWS SageMaker, CI/CD", "experience_required": "3+ years", "job_description": "Deploy ML models on AWS with CI/CD."},
        "cand": {"name": "C12", "skills": "Python, Docker, Kubernetes, CI/CD, AWS, TensorFlow", "experience": "3 years", "education": "M.Tech", "projects": '[{"title":"Model Serving"}]', "certifications": ""},
        "expected": "Recommended",
    },
    {
        "id": 13,
        "job": {"job_title": "NLP Research Engineer", "department": "AI", "required_skills": "Python, NLP, PyTorch, Hugging Face, RAG, Docker", "experience_required": "2+ years", "job_description": "Fine-tune transformer models for document intelligence."},
        "cand": {"name": "C13", "skills": "Python, Natural Language Processing, PyTorch, Transformers, LangChain", "experience": "2 years", "education": "B.Tech", "projects": '[{"title":"DocQA"}]', "certifications": ""},
        "expected": "Recommended",
    },
    {
        "id": 14,
        "job": {"job_title": "Full Stack MERN Developer", "department": "Web", "required_skills": "MongoDB, Express.js, React, Node.js, Docker", "experience_required": "2+ years", "job_description": "Full-stack JavaScript application development."},
        "cand": {"name": "C14", "skills": "MongoDB, Express.js, React, Node.js, JavaScript", "experience": "2 years", "education": "B.Tech CS", "projects": '[{"title":"ShopApp"}]', "certifications": ""},
        "expected": "Recommended",
    },
    {
        "id": 15,
        "job": {"job_title": "Software Engineer - Distributed Systems", "department": "Core", "required_skills": "Go, Distributed Systems, Kubernetes, Redis, PostgreSQL", "experience_required": "3+ years", "job_description": "Build low-latency distributed storage services."},
        "cand": {"name": "C15", "skills": "Golang, Distributed Systems, Redis, PostgreSQL, Docker", "experience": "3 years", "education": "B.Tech", "projects": '[{"title":"KV Store"}]', "certifications": ""},
        "expected": "Recommended",
    },
    {
        "id": 16,
        "job": {"job_title": "Data Scientist", "department": "Analytics", "required_skills": "Python, Machine Learning, Scikit-Learn, SQL, Tableau", "experience_required": "2+ years", "job_description": "Predictive modeling and BI dashboards."},
        "cand": {"name": "C16", "skills": "Python, ML, Scikit-Learn, SQL, Pandas, NumPy", "experience": "2.5 years", "education": "B.S. Data Science", "projects": '[{"title":"Churn Predictor"}]', "certifications": ""},
        "expected": "Recommended",
    },

    # --- Tier 3: Consider with Training (8 cases) ---
    {
        "id": 17,
        "job": {"job_title": "Senior Cloud Architect", "department": "Cloud", "required_skills": "AWS, Terraform, Kubernetes, Microservices, System Design", "experience_required": "5+ years", "job_description": "Architect multi-region cloud infrastructure."},
        "cand": {"name": "C17", "skills": "AWS, Docker, Python, Linux", "experience": "3 years", "education": "B.Tech", "projects": '[{"title":"Cloud Deploy"}]', "certifications": ""},
        "expected": "Consider with Training",
    },
    {
        "id": 18,
        "job": {"job_title": "Senior Machine Learning Engineer", "department": "AI", "required_skills": "Python, PyTorch, TensorFlow, Kubernetes, MLOps, AWS SageMaker", "experience_required": "5+ years", "job_description": "Enterprise ML pipelines at scale."},
        "cand": {"name": "C18", "skills": "Python, PyTorch, Scikit-Learn, SQL", "experience": "2 years", "education": "B.Tech CS", "projects": '[{"title":"Image Classifier"}]', "certifications": ""},
        "expected": "Consider with Training",
    },
    {
        "id": 19,
        "job": {"job_title": "Full Stack Engineer", "department": "Product", "required_skills": "React, TypeScript, FastAPI, PostgreSQL, Docker, AWS", "experience_required": "3+ years", "job_description": "End-to-end web engineering."},
        "cand": {"name": "C19", "skills": "React, JavaScript, Python, Flask", "experience": "2 years", "education": "B.E.", "projects": '[{"title":"Blog App"}]', "certifications": ""},
        "expected": "Consider with Training",
    },
    {
        "id": 20,
        "job": {"job_title": "DevOps Lead", "department": "Infra", "required_skills": "Kubernetes, Terraform, Jenkins, Prometheus, Grafana, AWS", "experience_required": "4+ years", "job_description": "Observability and GitOps deployment automation."},
        "cand": {"name": "C20", "skills": "Docker, Jenkins, Linux, Git, AWS", "experience": "2 years", "education": "B.Tech", "projects": "", "certifications": ""},
        "expected": "Consider with Training",
    },
    {
        "id": 21,
        "job": {"job_title": "Data Platform Engineer", "department": "Data", "required_skills": "Python, Apache Kafka, Snowflake, Airflow, Kubernetes, SQL", "experience_required": "4+ years", "job_description": "Real-time data streaming and warehouse architecture."},
        "cand": {"name": "C21", "skills": "Python, SQL, PostgreSQL, Pandas", "experience": "3 years", "education": "B.Tech", "projects": '[{"title":"SQL Analytics"}]', "certifications": ""},
        "expected": "Consider with Training",
    },
    {
        "id": 22,
        "job": {"job_title": "Backend Go Engineer", "department": "Core", "required_skills": "Go, gRPC, Kubernetes, Redis, PostgreSQL, Microservices", "experience_required": "3+ years", "job_description": "High throughput backend APIs in Go."},
        "cand": {"name": "C22", "skills": "Golang, PostgreSQL, Docker, RESTful APIs", "experience": "1.5 years", "education": "B.Tech", "projects": '[{"title":"REST API"}]', "certifications": ""},
        "expected": "Consider with Training",
    },
    {
        "id": 23,
        "job": {"job_title": "AI Platform Engineer", "department": "AI", "required_skills": "Python, LLM, RAG, Kubernetes, FastAPI, Redis", "experience_required": "3+ years", "job_description": "Productionize enterprise RAG pipelines."},
        "cand": {"name": "C23", "skills": "Python, FastAPI, LangChain, SQL", "experience": "2 years", "education": "B.Tech CS", "projects": "", "certifications": ""},
        "expected": "Consider with Training",
    },
    {
        "id": 24,
        "job": {"job_title": "Java Backend Engineer", "department": "Enterprise", "required_skills": "Java, Spring Boot, Kafka, Docker, Kubernetes, Oracle", "experience_required": "4+ years", "job_description": "Banking transaction processing."},
        "cand": {"name": "C24", "skills": "Java, Spring Boot, MySQL, Git", "experience": "2 years", "education": "B.E.", "projects": "", "certifications": ""},
        "expected": "Consider with Training",
    },

    # --- Tier 4: Underqualified / Domain Mismatch (8 cases) ---
    {
        "id": 25,
        "job": {"job_title": "Senior Machine Learning Engineer", "department": "AI", "required_skills": "Python, PyTorch, TensorFlow, Kubernetes, MLOps, AWS SageMaker", "experience_required": "6+ years", "job_description": "Lead deep learning systems."},
        "cand": {"name": "C25", "skills": "HTML5, CSS3, Bootstrap, WordPress", "experience": "1 year", "education": "B.A.", "projects": "", "certifications": ""},
        "expected": "Underqualified",
    },
    {
        "id": 26,
        "job": {"job_title": "Staff Java Distributed Systems Architect", "department": "Enterprise", "required_skills": "Java, Spring Boot, Apache Kafka, Cassandra, Kubernetes, System Design", "experience_required": "7+ years", "job_description": "High-scale financial core ledger."},
        "cand": {"name": "C26", "skills": "Figma, Photoshop, HTML5, CSS3", "experience": "1 year", "education": "B.Des", "projects": "", "certifications": ""},
        "expected": "Underqualified",
    },
    {
        "id": 27,
        "job": {"job_title": "Principal Site Reliability Engineer", "department": "Infra", "required_skills": "Kubernetes, Terraform, Golang, Prometheus, Linux, AWS", "experience_required": "6+ years", "job_description": "Global multi-cloud reliability."},
        "cand": {"name": "C27", "skills": "Microsoft Excel, Power BI, Accounting", "experience": "2 years", "education": "B.Com", "projects": "", "certifications": ""},
        "expected": "Underqualified",
    },
    {
        "id": 28,
        "job": {"job_title": "Computer Vision & Autonomous Robotics Lead", "department": "Robotics", "required_skills": "C++, ROS, Computer Vision, OpenCV, PyTorch, CUDA", "experience_required": "5+ years", "job_description": "Real-time SLAM and perception."},
        "cand": {"name": "C28", "skills": "React, Tailwind CSS, Next.js, GraphQL", "experience": "1 year", "education": "BCA", "projects": "", "certifications": ""},
        "expected": "Underqualified",
    },
    {
        "id": 29,
        "job": {"job_title": "Senior iOS Swift Architect", "department": "Mobile", "required_skills": "Swift, SwiftUI, CoreData, Combine, Xcode, CI/CD", "experience_required": "5+ years", "job_description": "Build flagship iOS applications."},
        "cand": {"name": "C29", "skills": "SQL, Tableau, Excel, Statistics", "experience": "1 year", "education": "BBA", "projects": "", "certifications": ""},
        "expected": "Underqualified",
    },
    {
        "id": 30,
        "job": {"job_title": "Rust Blockchain Systems Engineer", "department": "Protocol", "required_skills": "Rust, Distributed Systems, Cryptography, Linux, Docker", "experience_required": "4+ years", "job_description": "Consensus protocol implementation in Rust."},
        "cand": {"name": "C30", "skills": "PHP, WordPress, MySQL, HTML", "experience": "1 year", "education": "B.Sc", "projects": "", "certifications": ""},
        "expected": "Underqualified",
    },
    {
        "id": 31,
        "job": {"job_title": "Senior Data Warehouse Architect", "department": "Data", "required_skills": "Snowflake, BigQuery, Apache Kafka, Spark, Scala, Terraform", "experience_required": "6+ years", "job_description": "Petabyte scale data lakehouse."},
        "cand": {"name": "C31", "skills": "Manual Testing, Jira, Excel", "experience": "1 year", "education": "B.Sc", "projects": "", "certifications": ""},
        "expected": "Underqualified",
    },
    {
        "id": 32,
        "job": {"job_title": "Deep Learning Compiler Engineer", "department": "AI Systems", "required_skills": "C++, CUDA, PyTorch, LLVM, Compiler Design, Linux", "experience_required": "5+ years", "job_description": "Optimize GPU kernels and ML compilers."},
        "cand": {"name": "C32", "skills": "Digital Marketing, SEO, Content Writing", "experience": "2 years", "education": "B.A.", "projects": "", "certifications": ""},
        "expected": "Underqualified",
    },
]


def test_faiss_and_embedding_engine():
    print("\n[1/4] Verifying FAISS + all-MiniLM-L6-v2 Vector Store...")
    job_txt = build_job_embedding_text(
        job_title="Senior Machine Learning Engineer",
        department="AI",
        required_skills="Python, PyTorch, RAG, Kubernetes",
        experience_required="3+ years",
        job_description="Build production LLM and retrieval pipelines.",
    )
    cand_strong = build_candidate_embedding_text(
        skills="Python, PyTorch, Retrieval-Augmented Generation, K8s",
        experience="4 years",
        education="M.Tech AI",
        projects='[{"title": "JurisAI RAG Analyzer"}]',
    )
    cand_weak = build_candidate_embedding_text(
        skills="HTML5, CSS3, WordPress, Photoshop",
        experience="1 year",
        education="B.Des",
    )
    sim_strong = vector_store.compute_similarity_pair(cand_strong, job_txt, candidate_id=99001, job_id=99001)
    sim_weak = vector_store.compute_similarity_pair(cand_weak, job_txt, candidate_id=99002, job_id=99001)

    info = vector_store.info()
    print(f"    Vector Store Info: {info}")
    print(f"    Strong AI Candidate FAISS Similarity: {sim_strong}% vs Mismatch Candidate: {sim_weak}%")
    assert info["faiss_available"] is True, "FAISS must be installed and available"
    assert sim_strong > sim_weak + 15.0, f"Expected strong semantic separation, got {sim_strong} vs {sim_weak}"
    print("    [PASS] FAISS + embedding similarity separation verified.")


def test_llm_fallback_chain():
    print("\n[2/4] Verifying LLM Fallback Chain (Azure OpenAI -> Google AI Studio Gemini -> Local FAISS+Ontology)...")
    profile = {"name": "Test Cand", "skills": "Python, FastAPI", "experience": "3 years"}
    job = {"job_title": "Backend Engineer", "required_skills": "Python, FastAPI, Docker", "experience_required": "2+ years"}

    # Simulate Azure configured + working
    mock_azure_out = {
        "skill_match_percent": 80.0,
        "experience_match_percent": 95.0,
        "hiring_score": 84.0,
        "matched_skills": ["Python", "FastAPI"],
        "missing_skills": ["Docker"],
        "recommendation": "Highly Recommended",
        "recommendation_badge": "success",
        "semantic_fit_summary": "Strong Python API background.",
        "learning_recommendations": [],
        "scoring_engine": "azure_openai+faiss",
    }
    mock_gemini_out = dict(mock_azure_out, scoring_engine="google_gemini+faiss")

    with patch.object(llm_matcher.settings, "AZURE_OPENAI_API_KEY", "sk-real-azure"), \
         patch.object(llm_matcher.settings, "AZURE_OPENAI_ENDPOINT", "https://my-res.openai.azure.com/"), \
         patch.object(llm_matcher.settings, "GEMINI_API_KEY", "AIzaSy-real-gemini"):
        # Case A: Azure succeeds
        with patch.object(llm_matcher, "_call_azure_openai", return_value=mock_azure_out), \
             patch.object(llm_matcher, "_call_google_gemini", return_value=mock_gemini_out):
            res_a = llm_matcher.evaluate_with_llm(profile, job, 78.5)
            assert res_a["scoring_engine"] == "azure_openai+faiss"

        # Case B: Azure fails (returns None), falls back to Google Gemini
        with patch.object(llm_matcher, "_call_azure_openai", return_value=None), \
             patch.object(llm_matcher, "_call_google_gemini", return_value=mock_gemini_out):
            res_b = llm_matcher.evaluate_with_llm(profile, job, 78.5)
            assert res_b["scoring_engine"] == "google_gemini+faiss"

        # Case C: Both fail -> returns None -> hybrid local scorer takes over
        with patch.object(llm_matcher, "_call_azure_openai", return_value=None), \
             patch.object(llm_matcher, "_call_google_gemini", return_value=None):
            res_c = llm_matcher.evaluate_with_llm(profile, job, 78.5)
            assert res_c is None

    print("    [PASS] Azure OpenAI -> Google Gemini -> Local FAISS+Ontology fallback chain verified.")


def test_32_cases_matching_accuracy():
    print(f"\n[3/4] Running Milestone 2 Evaluation on {len(EVALUATION_CASES)} Labeled Test Cases...")
    correct = 0
    adjacent_or_exact = 0
    tier_order = ["Underqualified", "Consider with Training", "Recommended", "Highly Recommended"]

    mismatches = []
    for case in EVALUATION_CASES:
        res = evaluate_candidate_match(
            candidate_skills_raw=case["cand"]["skills"],
            job_skills_raw=case["job"]["required_skills"],
            candidate_exp_raw=case["cand"]["experience"],
            job_exp_raw=case["job"]["experience_required"],
            candidate_profile=case["cand"],
            job_info=case["job"],
            use_vector=True,
            use_llm=False,  # Benchmark deterministic FAISS + all-MiniLM-L6-v2 + Ontology engine
        )
        predicted = res["recommendation"]
        expected = case["expected"]

        # Verify SkillGapReport components exist for 100% of evaluated cases
        assert isinstance(res["matched_skills"], list)
        assert isinstance(res["missing_skills"], list)
        assert len(res["learning_recommendations"]) >= 1
        assert len(res["recommended_courses"]) >= 1

        if predicted == expected:
            correct += 1
            adjacent_or_exact += 1
        else:
            # Also track if within 1 adjacent positive/negative bucket
            idx_p = tier_order.index(predicted)
            idx_e = tier_order.index(expected)
            if abs(idx_p - idx_e) == 1 and ((idx_p >= 2 and idx_e >= 2) or (idx_p <= 1 and idx_e <= 1)):
                adjacent_or_exact += 1
            mismatches.append((case["id"], expected, predicted, res["hiring_score"], res["skill_match_score"], res["experience_match_score"], res["semantic_similarity"]))

    exact_accuracy = (correct / len(EVALUATION_CASES)) * 100.0
    print(f"    Exact Tier Accuracy: {correct}/{len(EVALUATION_CASES)} ({exact_accuracy:.1f}%)")
    if mismatches:
        print("    Mismatches:")
        for m in mismatches:
            print(f"      Case #{m[0]}: expected='{m[1]}', got='{m[2]}' (hiring={m[3]}, skill={m[4]}, exp={m[5]}, sim={m[6]})")

    assert exact_accuracy >= 85.0, f"Milestone 2 requires >=85% accuracy, got {exact_accuracy:.1f}%"
    print(f"    [PASS] Candidate-Job Matching Accuracy = {exact_accuracy:.1f}% (>= 85% requirement met!).")


def test_ranking_and_100pct_skill_gap_persistence():
    print("\n[4/4] Verifying Ranking Engine & 100% SkillGapReport DB Persistence...")
    db = SessionLocal()
    init_db(db)
    created_job_id = None
    created_cand_ids = []
    try:
        test_job = Job(
            job_title="M2 Evaluation Backend Engineer",
            department="Platform",
            company="TestCorp",
            required_skills="Python, FastAPI, Docker, Kubernetes, PostgreSQL",
            experience_required="3+ years",
            job_description="Design distributed Python backend APIs.",
            is_demo=False,
        )
        db.add(test_job)
        db.commit()
        db.refresh(test_job)
        created_job_id = test_job.job_id

        test_cands = [
            ("Top Match Cand", "top.m2@example.com", "Python, FastAPI, Docker, K8s, Postgres", "4 years"),
            ("Mid Match Cand", "mid.m2@example.com", "Python, FastAPI, Postgres", "3 years"),
            ("Low Match Cand", "low.m2@example.com", "HTML, CSS, WordPress", "1 year"),
        ]
        eval_rows = []
        for name, email, skills, exp in test_cands:
            c = Candidate(
                name=name,
                email=email,
                skills=skills,
                experience=exp,
                education="B.Tech CS",
                is_demo=False,
            )
            db.add(c)
            db.commit()
            db.refresh(c)
            created_cand_ids.append(c.candidate_id)

            res = evaluate_candidate_match(
                candidate_skills_raw=c.skills,
                job_skills_raw=test_job.required_skills,
                candidate_exp_raw=c.experience,
                job_exp_raw=test_job.experience_required,
                candidate_profile={"name": c.name, "skills": c.skills, "experience": c.experience, "education": c.education},
                job_info={"job_title": test_job.job_title, "required_skills": test_job.required_skills, "experience_required": test_job.experience_required, "job_description": test_job.job_description},
                candidate_id=c.candidate_id,
                job_id=test_job.job_id,
                use_vector=True,
                use_llm=False,
            )
            persist_match_and_skill_gap(db=db, candidate_id=c.candidate_id, job_id=test_job.job_id, eval_res=res)
            eval_rows.append({
                "candidate_id": c.candidate_id,
                "name": c.name,
                "hiring_score": res["hiring_score"],
                "match_score": res["match_score"],
                "semantic_similarity": res["semantic_similarity"],
            })
        db.commit()

        ranked = rank_candidates_for_job(eval_rows)
        assert [r["name"] for r in ranked] == ["Top Match Cand", "Mid Match Cand", "Low Match Cand"]
        assert [r["rank"] for r in ranked] == [1, 2, 3]

        # Verify 100% SkillGapReport coverage
        matches_count = db.query(CandidateMatch).filter(CandidateMatch.job_id == created_job_id).count()
        gaps_count = db.query(SkillGapReport).filter(SkillGapReport.job_id == created_job_id).count()
        assert matches_count == 3 and gaps_count == 3, f"Expected 3/3 SkillGapReports, got {gaps_count}/{matches_count}"
        print(f"    [PASS] Ranking order verified (#1 {ranked[0]['name']}, #2 {ranked[1]['name']}, #3 {ranked[2]['name']}) and 100% ({gaps_count}/{matches_count}) SkillGapReports persisted.")
    finally:
        if created_job_id:
            db.query(SkillGapReport).filter(SkillGapReport.job_id == created_job_id).delete()
            db.query(CandidateMatch).filter(CandidateMatch.job_id == created_job_id).delete()
            db.query(Job).filter(Job.job_id == created_job_id).delete()
        if created_cand_ids:
            db.query(Candidate).filter(Candidate.candidate_id.in_(created_cand_ids)).delete(synchronize_session=False)
        db.commit()
        db.close()


if __name__ == "__main__":
    print("=======================================================")
    print("MILESTONE 2: MATCHING, VECTOR SEARCH & SKILL GAP SUITE")
    print("=======================================================")
    test_faiss_and_embedding_engine()
    test_llm_fallback_chain()
    test_32_cases_matching_accuracy()
    test_ranking_and_100pct_skill_gap_persistence()
    print("\n*** ALL MILESTONE 2 TESTS PASSED! ***")
