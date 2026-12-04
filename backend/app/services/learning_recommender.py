"""
Learning Recommendation Generator (Milestone 2)
Maps missing skills from Skill Gap Analysis into structured upskilling learning paths
with priority, estimated duration, provider, and hands-on focus areas.
"""

from typing import List, Dict, Any, Optional
from app.services.skill_ontology import normalize_skill

CURATED_LEARNING_CATALOG: Dict[str, Dict[str, str]] = {
    "Python": {
        "course_title": "Python for Backend & AI Systems Engineering",
        "provider": "Coursera / DeepLearning.AI",
        "estimated_duration": "2-3 weeks",
        "resource_type": "Hands-on Specialization",
    },
    "Data Structures & Algorithms": {
        "course_title": "Algorithmic Toolbox & Data Structures Mastery",
        "provider": "UC San Diego / Coursera",
        "estimated_duration": "4-6 weeks",
        "resource_type": "Problem Solving & Coding Labs",
    },
    "Machine Learning": {
        "course_title": "Machine Learning Specialization (Supervised & Unsupervised)",
        "provider": "DeepLearning.AI / Stanford",
        "estimated_duration": "4 weeks",
        "resource_type": "Applied ML Projects",
    },
    "Deep Learning": {
        "course_title": "Deep Learning & Neural Networks Architecture Track",
        "provider": "DeepLearning.AI",
        "estimated_duration": "4 weeks",
        "resource_type": "Specialization",
    },
    "PyTorch": {
        "course_title": "Production Deep Learning with PyTorch",
        "provider": "PyTorch / Udacity",
        "estimated_duration": "3 weeks",
        "resource_type": "Project-Based Course",
    },
    "TensorFlow": {
        "course_title": "TensorFlow Developer Professional Certificate",
        "provider": "DeepLearning.AI",
        "estimated_duration": "3-4 weeks",
        "resource_type": "Certification Prep",
    },
    "Natural Language Processing (NLP)": {
        "course_title": "Natural Language Processing with Attention & Transformers",
        "provider": "DeepLearning.AI / Hugging Face",
        "estimated_duration": "3 weeks",
        "resource_type": "Applied NLP Lab",
    },
    "Large Language Models (LLM)": {
        "course_title": "Generative AI with Large Language Models",
        "provider": "AWS & DeepLearning.AI",
        "estimated_duration": "3 weeks",
        "resource_type": "Applied LLM Engineering",
    },
    "Generative AI": {
        "course_title": "Building Production Generative AI Applications",
        "provider": "DeepLearning.AI",
        "estimated_duration": "2-3 weeks",
        "resource_type": "Hands-on Track",
    },
    "Retrieval-Augmented Generation (RAG)": {
        "course_title": "RAG Pipelines, Vector Databases & Semantic Retrieval",
        "provider": "DeepLearning.AI / LangChain Academy",
        "estimated_duration": "2 weeks",
        "resource_type": "Short Course + Lab",
    },
    "Computer Vision": {
        "course_title": "Applied Computer Vision & Object Detection (YOLO/OpenCV)",
        "provider": "Roboflow / OpenCV University",
        "estimated_duration": "3 weeks",
        "resource_type": "Vision Pipeline Lab",
    },
    "MLOps": {
        "course_title": "Machine Learning Engineering for Production (MLOps)",
        "provider": "DeepLearning.AI",
        "estimated_duration": "4 weeks",
        "resource_type": "Production Systems Track",
    },
    "Kubernetes": {
        "course_title": "Kubernetes for Developers (CKAD Readiness Track)",
        "provider": "Cloud Native Computing Foundation (CNCF)",
        "estimated_duration": "3 weeks",
        "resource_type": "Container Orchestration Lab",
    },
    "Docker": {
        "course_title": "Docker & Containerized Microservices Essentials",
        "provider": "Docker / Pluralsight",
        "estimated_duration": "1-2 weeks",
        "resource_type": "Hands-on Lab",
    },
    "Amazon Web Services (AWS)": {
        "course_title": "AWS Solutions Architect & Cloud Deployment Essentials",
        "provider": "AWS Skill Builder",
        "estimated_duration": "3-4 weeks",
        "resource_type": "Cloud Certification Track",
    },
    "AWS SageMaker": {
        "course_title": "End-to-End Model Training & Hosting with AWS SageMaker",
        "provider": "AWS Skill Builder",
        "estimated_duration": "2 weeks",
        "resource_type": "Cloud ML Lab",
    },
    "Microsoft Azure": {
        "course_title": "Designing & Deploying AI Solutions on Microsoft Azure",
        "provider": "Microsoft Learn",
        "estimated_duration": "2-3 weeks",
        "resource_type": "Cloud Track",
    },
    "Google Cloud Platform (GCP)": {
        "course_title": "Architecting Scalable Applications on Google Cloud",
        "provider": "Google Cloud Skills Boost",
        "estimated_duration": "3 weeks",
        "resource_type": "Cloud Lab",
    },
    "FastAPI": {
        "course_title": "High-Performance Async APIs with FastAPI & Pydantic",
        "provider": "TestDriven.io / FastAPI Docs",
        "estimated_duration": "1-2 weeks",
        "resource_type": "Backend Microservice Lab",
    },
    "React": {
        "course_title": "Modern React Architecture, Hooks & State Management",
        "provider": "Meta / Frontend Masters",
        "estimated_duration": "3 weeks",
        "resource_type": "Frontend Engineering Track",
    },
    "TypeScript": {
        "course_title": "Type-Safe Full-Stack Engineering with TypeScript",
        "provider": "Total TypeScript / Microsoft Learn",
        "estimated_duration": "2 weeks",
        "resource_type": "Hands-on Track",
    },
    "Node.js": {
        "course_title": "Scalable Backend Services with Node.js & Express",
        "provider": "IBM / Coursera",
        "estimated_duration": "2-3 weeks",
        "resource_type": "Backend Lab",
    },
    "PostgreSQL": {
        "course_title": "PostgreSQL Query Optimization, Indexing & Schema Design",
        "provider": "PostgreSQL / Coursera",
        "estimated_duration": "2 weeks",
        "resource_type": "Database Engineering Lab",
    },
    "SQL": {
        "course_title": "Advanced SQL Analytics & Relational Data Modeling",
        "provider": "Mode / DataCamp",
        "estimated_duration": "1-2 weeks",
        "resource_type": "Interactive Lab",
    },
    "Redis": {
        "course_title": "In-Memory Caching, Queues & Pub/Sub with Redis",
        "provider": "Redis University",
        "estimated_duration": "1 week",
        "resource_type": "Certification Course",
    },
    "Apache Kafka": {
        "course_title": "Event-Driven Microservices with Apache Kafka",
        "provider": "Confluent Developer",
        "estimated_duration": "2-3 weeks",
        "resource_type": "Streaming Architecture Lab",
    },
    "CI/CD": {
        "course_title": "Automated CI/CD Pipelines with GitHub Actions & Jenkins",
        "provider": "GitHub Skills / Linux Foundation",
        "estimated_duration": "1-2 weeks",
        "resource_type": "DevOps Workshop",
    },
    "Terraform": {
        "course_title": "Infrastructure as Code (IaC) with Terraform",
        "provider": "HashiCorp Learn",
        "estimated_duration": "2 weeks",
        "resource_type": "Cloud Automation Lab",
    },
    "System Design": {
        "course_title": "Scalable Distributed System Design & Architecture",
        "provider": "Educative / ByteByteGo",
        "estimated_duration": "4 weeks",
        "resource_type": "Architecture Case Studies",
    },
    "Microservices": {
        "course_title": "Designing Resilient Microservices & API Gateways",
        "provider": "Coursera / IBM",
        "estimated_duration": "3 weeks",
        "resource_type": "Architecture Track",
    },
    "Java": {
        "course_title": "Enterprise Java & Concurrency Engineering",
        "provider": "Oracle University / Coursera",
        "estimated_duration": "3 weeks",
        "resource_type": "Core Engineering Track",
    },
    "Spring Boot": {
        "course_title": "Production REST Microservices with Spring Boot",
        "provider": "Spring Academy",
        "estimated_duration": "3 weeks",
        "resource_type": "Backend Track",
    },
    "GraphQL": {
        "course_title": "Full-Stack APIs with GraphQL & Schema Federation",
        "provider": "Apollo Odyssey",
        "estimated_duration": "1-2 weeks",
        "resource_type": "Hands-on Track",
    },
}


def generate_learning_recommendations(
    missing_skills: List[str],
    llm_recommendations: Optional[List[Dict[str, Any]]] = None,
    matched_skills: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Generate structured learning recommendations for missing competencies.
    Combines curated catalog tracks with any LLM-generated course suggestions.
    Returns:
      - learning_plan: List[dict] (skill, course_title, provider, priority, estimated_duration, resource_type)
      - recommended_courses: List[str] (backward-compatible summary strings)
      - recommendation_notes: str
    """
    matched_skills = matched_skills or []
    llm_by_skill: Dict[str, Dict[str, Any]] = {}
    if llm_recommendations:
        for item in llm_recommendations:
            if isinstance(item, dict) and item.get("skill"):
                norm = normalize_skill(str(item["skill"])).lower()
                llm_by_skill[norm] = item

    learning_plan: List[Dict[str, str]] = []
    seen_skills = set()

    for idx, raw_skill in enumerate(missing_skills):
        canonical = normalize_skill(raw_skill) or raw_skill
        key = canonical.lower()
        if key in seen_skills:
            continue
        seen_skills.add(key)

        priority = "High" if idx < 3 else "Medium"
        catalog_entry = CURATED_LEARNING_CATALOG.get(canonical)
        llm_entry = llm_by_skill.get(key)

        if catalog_entry:
            course_title = (
                (llm_entry.get("course_title") if llm_entry else None)
                or catalog_entry["course_title"]
            )
            provider = catalog_entry["provider"]
            duration = (
                (llm_entry.get("estimated_duration") if llm_entry else None)
                or catalog_entry["estimated_duration"]
            )
            resource_type = catalog_entry["resource_type"]
        elif llm_entry:
            course_title = str(llm_entry.get("course_title") or f"{canonical} Applied Engineering & Certification")
            provider = str(llm_entry.get("provider") or "Coursera / Official Documentation")
            duration = str(llm_entry.get("estimated_duration") or "2-3 weeks")
            resource_type = "Guided Hands-on Track"
            priority = str(llm_entry.get("priority") or priority)
        else:
            course_title = f"{canonical} Applied Mastery & Production Implementation"
            provider = "Coursera / Official Technical Track"
            duration = "2-3 weeks"
            resource_type = "Hands-on Project Track"

        learning_plan.append({
            "skill": canonical,
            "course_title": course_title,
            "provider": provider,
            "priority": priority,
            "estimated_duration": duration,
            "resource_type": resource_type,
        })

    if not missing_skills:
        learning_plan = [
            {
                "skill": "Role Readiness & System Architecture",
                "course_title": "Advanced System Design & Technical Leadership Track",
                "provider": "ByteByteGo / Coursera",
                "priority": "Medium",
                "estimated_duration": "2 weeks",
                "resource_type": "Enrichment Track",
            }
        ]
        recommended_courses = [
            "Advanced System Design & Technical Leadership Track (2 weeks)",
            "Production Observability & Performance Optimization",
        ]
        recommendation_notes = (
            "Candidate satisfies all mandatory skill requirements for this role. "
            "No critical skill gaps detected."
        )
    else:
        recommended_courses = [
            f"{item['course_title']} ({item['skill']} • {item['estimated_duration']})"
            for item in learning_plan[:4]
        ]
        strengths_str = ", ".join(matched_skills[:3]) if matched_skills else "core engineering fundamentals"
        gaps_str = ", ".join([item["skill"] for item in learning_plan[:5]])
        recommendation_notes = (
            f"Candidate demonstrates solid proficiency in {strengths_str}. "
            f"Prioritize targeted upskilling in {gaps_str} to close remaining role requirements."
        )

    return {
        "learning_plan": learning_plan,
        "recommended_courses": recommended_courses,
        "recommendation_notes": recommendation_notes,
    }
