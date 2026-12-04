"""
AI Embedding Generator & FAISS Vector Store Service (Milestone 2)
- Generates 384-dimensional normalized sentence embeddings using `all-MiniLM-L6-v2`.
- Stores and queries Job and Candidate embeddings in persistent FAISS indices (`IndexIDMap2(IndexFlatIP)`).
"""

import os
import json
import logging
import hashlib
from typing import Dict, List, Optional, Tuple, Any
import numpy as np

from app.core.config import settings

logger = logging.getLogger(__name__)

EMBEDDING_DIM = 384

try:
    import faiss  # type: ignore
    FAISS_AVAILABLE = True
except ImportError:
    faiss = None
    FAISS_AVAILABLE = False


class EmbeddingEngine:
    """Lazy-loading singleton wrapper around SentenceTransformer (`all-MiniLM-L6-v2`)."""

    def __init__(self, model_name: str = settings.EMBEDDING_MODEL_NAME):
        self.model_name = model_name
        self._model = None
        self._load_attempted = False
        self.backend_name = "uninitialized"
        self._cache: Dict[str, np.ndarray] = {}

    def _ensure_model(self):
        if self._load_attempted:
            return
        self._load_attempted = True
        try:
            from sentence_transformers import SentenceTransformer  # type: ignore

            # Prefer workspace local cache to avoid network calls / HF Hub retry delays
            local_cache_dir = os.path.join(
                os.path.dirname(settings.VECTOR_STORE_DIR),
                "model_cache",
                self.model_name.replace("/", "_"),
            )
            if os.path.isdir(local_cache_dir) and os.listdir(local_cache_dir):
                self._model = SentenceTransformer(local_cache_dir, local_files_only=True)
                self.backend_name = self.model_name
                logger.info("Loaded SentenceTransformer from local cache: %s", local_cache_dir)
                return

            try:
                self._model = SentenceTransformer(self.model_name, local_files_only=True)
            except Exception:
                self._model = SentenceTransformer(self.model_name)
            self.backend_name = self.model_name
            logger.info("Loaded SentenceTransformer model: %s", self.model_name)
        except Exception as exc:
            logger.warning(
                "Could not load SentenceTransformer '%s' (%s). Using deterministic hashed n-gram fallback.",
                self.model_name,
                exc,
            )
            self._model = None
            self.backend_name = "hashed-ngram-fallback"

    @staticmethod
    def _fallback_embed(text: str) -> np.ndarray:
        """Deterministic 384-dim L2-normalized hashed word + char-ngram projection fallback."""
        vec = np.zeros(EMBEDDING_DIM, dtype=np.float32)
        cleaned = " ".join((text or "").lower().split())
        if not cleaned:
            return vec
        tokens = cleaned.split()
        features = list(tokens)
        # Add word bigrams and character trigrams
        for i in range(len(tokens) - 1):
            features.append(f"{tokens[i]}_{tokens[i + 1]}")
        for tok in tokens:
            if len(tok) >= 3:
                for i in range(len(tok) - 2):
                    features.append(tok[i : i + 3])
        for feat in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(digest[:4], "little") % EMBEDDING_DIM
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[idx] += sign
        norm = float(np.linalg.norm(vec))
        if norm > 1e-12:
            vec = vec / norm
        return vec.astype(np.float32)

    def encode_one(self, text: str) -> np.ndarray:
        """Return a 1D L2-normalized float32 embedding of shape (384,)."""
        key = (text or "").strip()
        if not key:
            return np.zeros(EMBEDDING_DIM, dtype=np.float32)
        if key in self._cache:
            return self._cache[key]

        self._ensure_model()
        if self._model is not None:
            vec = self._model.encode(key, normalize_embeddings=True, show_progress_bar=False)
            arr = np.asarray(vec, dtype=np.float32).reshape(-1)
            norm = float(np.linalg.norm(arr))
            if norm > 1e-12:
                arr = arr / norm
        else:
            arr = self._fallback_embed(key)

        if len(self._cache) > 4096:
            self._cache.clear()
        self._cache[key] = arr
        return arr

    def encode_batch(self, texts: List[str]) -> np.ndarray:
        """Return a 2D L2-normalized float32 array of shape (N, 384)."""
        if not texts:
            return np.zeros((0, EMBEDDING_DIM), dtype=np.float32)
        self._ensure_model()
        missing_indices = [i for i, t in enumerate(texts) if (t or "").strip() not in self._cache]
        if missing_indices:
            if self._model is not None:
                missing_texts = [(texts[i] or "").strip() for i in missing_indices]
                encoded = self._model.encode(
                    missing_texts, normalize_embeddings=True, show_progress_bar=False
                )
                for idx, vec in zip(missing_indices, encoded):
                    arr = np.asarray(vec, dtype=np.float32).reshape(-1)
                    norm = float(np.linalg.norm(arr))
                    if norm > 1e-12:
                        arr = arr / norm
                    self._cache[(texts[idx] or "").strip()] = arr
            else:
                for idx in missing_indices:
                    t = (texts[idx] or "").strip()
                    self._cache[t] = self._fallback_embed(t)
        return np.vstack([self.encode_one(t) for t in texts]).astype(np.float32)


class FaissVectorStore:
    """
    Persistent FAISS vector store for Job and Candidate embeddings.
    Uses IndexIDMap2 wrapping IndexFlatIP (cosine similarity on normalized vectors).
    """

    def __init__(self, store_dir: str = settings.VECTOR_STORE_DIR):
        self.store_dir = store_dir
        self.engine = EmbeddingEngine(settings.EMBEDDING_MODEL_NAME)
        self.jobs_index_path = os.path.join(self.store_dir, "jobs.faiss")
        self.cands_index_path = os.path.join(self.store_dir, "candidates.faiss")
        self._jobs_index = None
        self._cands_index = None
        self._mem_jobs: Dict[int, np.ndarray] = {}
        self._mem_cands: Dict[int, np.ndarray] = {}

    def _init_index(self, path: str):
        if not FAISS_AVAILABLE:
            return None
        os.makedirs(self.store_dir, exist_ok=True)
        if os.path.exists(path):
            try:
                return faiss.read_index(path)
            except Exception as exc:
                logger.warning("Failed to load FAISS index at %s (%s). Reinitializing.", path, exc)
        base = faiss.IndexFlatIP(EMBEDDING_DIM)
        return faiss.IndexIDMap2(base)

    def _get_jobs_index(self):
        if self._jobs_index is None and FAISS_AVAILABLE:
            self._jobs_index = self._init_index(self.jobs_index_path)
        return self._jobs_index

    def _get_cands_index(self):
        if self._cands_index is None and FAISS_AVAILABLE:
            self._cands_index = self._init_index(self.cands_index_path)
        return self._cands_index

    def _upsert(self, index, path: str, mem_store: Dict[int, np.ndarray], item_id: int, vec: np.ndarray):
        mem_store[int(item_id)] = vec
        if index is not None and FAISS_AVAILABLE:
            id_arr = np.array([int(item_id)], dtype=np.int64)
            vec_2d = np.expand_dims(vec, axis=0).astype(np.float32)
            try:
                index.remove_ids(id_arr)
            except Exception:
                pass
            index.add_with_ids(vec_2d, id_arr)
            try:
                os.makedirs(self.store_dir, exist_ok=True)
                faiss.write_index(index, path)
            except Exception as exc:
                logger.warning("Could not persist FAISS index to %s: %s", path, exc)

    def upsert_job(self, job_id: int, text: str) -> np.ndarray:
        vec = self.engine.encode_one(text)
        self._upsert(self._get_jobs_index(), self.jobs_index_path, self._mem_jobs, job_id, vec)
        return vec

    def upsert_candidate(self, candidate_id: int, text: str) -> np.ndarray:
        vec = self.engine.encode_one(text)
        self._upsert(self._get_cands_index(), self.cands_index_path, self._mem_cands, candidate_id, vec)
        return vec

    def delete_job(self, job_id: int) -> None:
        """Remove a deleted job's embedding from memory and the persisted FAISS index."""
        self._mem_jobs.pop(int(job_id), None)
        idx = self._get_jobs_index()
        if idx is not None and FAISS_AVAILABLE:
            id_arr = np.array([int(job_id)], dtype=np.int64)
            try:
                removed = idx.remove_ids(id_arr)
                if removed:
                    os.makedirs(self.store_dir, exist_ok=True)
                    faiss.write_index(idx, self.jobs_index_path)
            except Exception as exc:
                logger.warning("Could not remove job %s from FAISS index: %s", job_id, exc)

    def get_job_vector(self, job_id: int, fallback_text: Optional[str] = None) -> Optional[np.ndarray]:
        if job_id in self._mem_jobs:
            return self._mem_jobs[job_id]
        idx = self._get_jobs_index()
        if idx is not None and FAISS_AVAILABLE:
            try:
                reconstructed = idx.reconstruct(int(job_id))
                arr = np.asarray(reconstructed, dtype=np.float32)
                self._mem_jobs[job_id] = arr
                return arr
            except Exception:
                pass
        if fallback_text:
            return self.upsert_job(job_id, fallback_text)
        return None

    def get_candidate_vector(self, candidate_id: int, fallback_text: Optional[str] = None) -> Optional[np.ndarray]:
        if candidate_id in self._mem_cands:
            return self._mem_cands[candidate_id]
        idx = self._get_cands_index()
        if idx is not None and FAISS_AVAILABLE:
            try:
                reconstructed = idx.reconstruct(int(candidate_id))
                arr = np.asarray(reconstructed, dtype=np.float32)
                self._mem_cands[candidate_id] = arr
                return arr
            except Exception:
                pass
        if fallback_text:
            return self.upsert_candidate(candidate_id, fallback_text)
        return None

    def search_candidates_for_job(
        self,
        job_text: str,
        top_k: int = 50,
        allowed_candidate_ids: Optional[List[int]] = None,
    ) -> List[Tuple[int, float]]:
        """Query FAISS candidate index against a job description embedding."""
        query_vec = np.expand_dims(self.engine.encode_one(job_text), axis=0).astype(np.float32)
        idx = self._get_cands_index()
        results: List[Tuple[int, float]] = []

        if idx is not None and FAISS_AVAILABLE and idx.ntotal > 0:
            search_k = min(max(top_k * 3, 50), idx.ntotal)
            scores, ids = idx.search(query_vec, search_k)
            allowed_set = set(allowed_candidate_ids) if allowed_candidate_ids is not None else None
            for cid, sim in zip(ids[0], scores[0]):
                if cid == -1:
                    continue
                if allowed_set is not None and int(cid) not in allowed_set:
                    continue
                pct = cosine_to_percentage(float(sim))
                results.append((int(cid), pct))
                if len(results) >= top_k:
                    break
        elif self._mem_cands:
            allowed_set = set(allowed_candidate_ids) if allowed_candidate_ids is not None else None
            q = query_vec[0]
            for cid, vec in self._mem_cands.items():
                if allowed_set is not None and cid not in allowed_set:
                    continue
                sim = float(np.dot(q, vec))
                results.append((cid, cosine_to_percentage(sim)))
            results.sort(key=lambda x: x[1], reverse=True)
            results = results[:top_k]

        return results

    def compute_similarity_pair(
        self,
        candidate_text: str,
        job_text: str,
        candidate_id: Optional[int] = None,
        job_id: Optional[int] = None,
    ) -> float:
        """
        Compute cosine similarity (0-100%) between a candidate profile and a job description.
        When candidate_id/job_id are supplied, stores & retrieves vectors via FAISS IndexIDMap2.
        """
        if candidate_id is not None:
            cand_vec = self.upsert_candidate(candidate_id, candidate_text)
        else:
            cand_vec = self.engine.encode_one(candidate_text)

        if job_id is not None:
            job_vec = self.upsert_job(job_id, job_text)
        else:
            job_vec = self.engine.encode_one(job_text)

        # Compute inner product directly (and via FAISS IndexFlatIP when available)
        if FAISS_AVAILABLE:
            temp_idx = faiss.IndexFlatIP(EMBEDDING_DIM)
            temp_idx.add(np.expand_dims(cand_vec, axis=0).astype(np.float32))
            distances, _ = temp_idx.search(np.expand_dims(job_vec, axis=0).astype(np.float32), 1)
            cos_sim = float(distances[0][0])
        else:
            cos_sim = float(np.dot(cand_vec, job_vec))

        return cosine_to_percentage(cos_sim)

    def compute_cosine(self, text_a: str, text_b: str) -> float:
        """Return raw cosine similarity in [-1.0, 1.0] using `all-MiniLM-L6-v2`."""
        va = self.engine.encode_one(text_a)
        vb = self.engine.encode_one(text_b)
        return float(np.dot(va, vb))

    def info(self) -> Dict[str, Any]:
        return {
            "faiss_available": FAISS_AVAILABLE,
            "embedding_model": self.engine.backend_name if self.engine._load_attempted else self.engine.model_name,
            "embedding_dim": EMBEDDING_DIM,
            "indexed_jobs": self._get_jobs_index().ntotal if (FAISS_AVAILABLE and self._get_jobs_index()) else len(self._mem_jobs),
            "indexed_candidates": self._get_cands_index().ntotal if (FAISS_AVAILABLE and self._get_cands_index()) else len(self._mem_cands),
        }


def cosine_to_percentage(cos_sim: float) -> float:
    """
    Calibrate `all-MiniLM-L6-v2` cosine similarity to an interpretable 0-100% score.
    In MiniLM domain text space, unrelated profiles typically fall around 0.05-0.25,
    moderate domain overlap around 0.35-0.55, and strong alignment around 0.60-0.88+.
    """
    clamped = max(min(cos_sim, 1.0), 0.0)
    # Smoothly map [0.12, 0.85] -> [5.0, 99.0]
    scaled = ((clamped - 0.12) / 0.73) * 94.0 + 5.0
    return round(max(min(scaled, 99.0), 5.0), 1)


def build_job_embedding_text(
    job_title: str = "",
    department: str = "",
    required_skills: str = "",
    experience_required: str = "",
    job_description: str = "",
) -> str:
    parts = [
        job_title.strip() if job_title else "",
        department.strip() if department else "",
        required_skills.strip() if required_skills else "",
        job_description.strip() if job_description else "",
    ]
    return ". ".join([p for p in parts if p])


def build_candidate_embedding_text(
    skills: str = "",
    experience: str = "",
    education: str = "",
    projects: Any = "",
    certifications: Any = "",
) -> str:
    proj_text = ""
    if projects:
        if isinstance(projects, str):
            try:
                parsed = json.loads(projects)
                if isinstance(parsed, list):
                    proj_bits = []
                    for p in parsed:
                        if isinstance(p, dict):
                            t = p.get("title", "")
                            d = p.get("description", "")
                            h = " ".join(p.get("highlights", []) or [])
                            proj_bits.append(f"{t} {d or h}".strip())
                        else:
                            proj_bits.append(str(p))
                    proj_text = ". ".join([b for b in proj_bits if b])
                else:
                    proj_text = projects
            except Exception:
                proj_text = projects
        elif isinstance(projects, list):
            proj_text = ". ".join(str(p) for p in projects)

    cert_text = certifications if isinstance(certifications, str) else ", ".join(certifications or [])
    parts = [
        skills.strip() if skills else "",
        proj_text.strip() if proj_text else "",
        experience.strip() if experience else "",
        education.strip() if education else "",
        cert_text.strip() if cert_text else "",
    ]
    return ". ".join([p for p in parts if p])


# Shared global FAISS vector store instance
vector_store = FaissVectorStore()
