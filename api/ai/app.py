"""
FACE ATTENDANCE (노출튀) - AI Face Recognition Inference Sidecar Service
ArcFace 512-dimensional embedding extraction using FastAPI and ONNX Runtime.
Hardened with security controls: DoS/Decompression bomb defense, singleton model caching,
threadpool inference isolation, safe failure fallback, and private host binding.
"""

import asyncio
import hashlib
import hmac
import io
import logging
import os
from contextlib import asynccontextmanager
from typing import List, Optional, Tuple

import numpy as np
from PIL import Image
from fastapi import FastAPI, File, Header, HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

# 1. Decompression Bomb 방어: 최대 이미지 픽셀 수 제한 (약 3162x3162 픽셀 = 1천만 픽셀)
Image.MAX_IMAGE_PIXELS = 10_000_000
MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024  # 최대 5MB 제한
DEFAULT_MODEL_PACK = "buffalo_l"
DEFAULT_DET_SIZE = 640
MIN_DET_SIZE = 160
MAX_DET_SIZE = 1280
DEFAULT_MAX_CONCURRENT_INFERENCES = 1

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("ai_service")

# ONNX Runtime, InsightFace 세션 및 동시 추론 세마포어
face_analyzer = None
onnx_session = None
input_tensor_name = None
output_tensor_name = None
inference_semaphore: Optional[asyncio.Semaphore] = None


def get_internal_secret() -> str:
    """내부 인증 시크릿(환경변수 설정 시 활성화)."""
    return os.getenv("AI_INTERNAL_SECRET", "").strip()


def allow_mock_fallback() -> bool:
    """개발·테스트 전용 해시 폴백 허용 여부 (운영 기본값: False)."""
    return os.getenv("AI_ALLOW_MOCK_FALLBACK", "false").strip().lower() == "true"


def disable_model_load() -> bool:
    """단위 테스트 등에서 무거운 모델 로딩을 건너뛰기 위한 플래그."""
    return os.getenv("AI_DISABLE_MODEL_LOAD", "false").strip().lower() == "true"


def get_model_pack() -> str:
    """InsightFace 모델 팩 이름 (기본 buffalo_l)."""
    raw = os.getenv("AI_MODEL_PACK", "").strip()
    return raw or DEFAULT_MODEL_PACK


def get_det_size() -> Tuple[int, int]:
    """InsightFace 얼굴 검출 입력 해상도 (기본 640x640, 허용 범위 160~1280)."""
    raw = os.getenv("AI_DET_SIZE", "").strip()
    if not raw:
        return (DEFAULT_DET_SIZE, DEFAULT_DET_SIZE)
    try:
        size = int(raw)
    except ValueError:
        logger.warning(f"Invalid AI_DET_SIZE='{raw}', falling back to {DEFAULT_DET_SIZE}.")
        return (DEFAULT_DET_SIZE, DEFAULT_DET_SIZE)
    clamped = max(MIN_DET_SIZE, min(MAX_DET_SIZE, size))
    return (clamped, clamped)


def get_max_concurrent_inferences() -> int:
    """동시 추론 요청 최대 허용 수 (기본 1, 잘못된 값·0 이하 입력 시 기본값 폴백)."""
    raw = os.getenv("AI_MAX_CONCURRENT_INFERENCES", "").strip()
    if not raw:
        return DEFAULT_MAX_CONCURRENT_INFERENCES
    try:
        limit = int(raw)
    except ValueError:
        logger.warning(
            f"Invalid AI_MAX_CONCURRENT_INFERENCES='{raw}', falling back to {DEFAULT_MAX_CONCURRENT_INFERENCES}."
        )
        return DEFAULT_MAX_CONCURRENT_INFERENCES
    if limit < 1:
        logger.warning(
            f"Non-positive AI_MAX_CONCURRENT_INFERENCES='{raw}', falling back to {DEFAULT_MAX_CONCURRENT_INFERENCES}."
        )
        return DEFAULT_MAX_CONCURRENT_INFERENCES
    return limit


def get_insightface_root() -> str:
    """InsightFace 모델 루트 디렉터리 (INSIGHTFACE_HOME 우선, 기본 ~/.insightface)."""
    raw = os.getenv("INSIGHTFACE_HOME", "").strip()
    return os.path.expanduser(raw) if raw else os.path.expanduser("~/.insightface")


@asynccontextmanager
async def lifespan(app: FastAPI):
    global face_analyzer, onnx_session, input_tensor_name, output_tensor_name, inference_semaphore

    max_concurrent = get_max_concurrent_inferences()
    inference_semaphore = asyncio.Semaphore(max_concurrent)
    logger.info(f"Configured AI inference concurrency limit: {max_concurrent}")

    try:
        if disable_model_load():
            logger.info("AI_DISABLE_MODEL_LOAD=true: skipping model initialization.")
            yield
            return

        det_size = get_det_size()
        insightface_root = get_insightface_root()
        model_pack = get_model_pack()

        # 1. InsightFace 공식 모델 우선 시도 (필요한 detection + recognition 2개 모듈만 경량 로딩)
        try:
            from insightface.app import FaceAnalysis

            logger.info(
                f"Initializing InsightFace FaceAnalysis ({model_pack}, root={insightface_root}, det_size={det_size})..."
            )
            analyzer = FaceAnalysis(
                name=model_pack,
                root=insightface_root,
                allowed_modules=["detection", "recognition"],
                providers=["CPUExecutionProvider"],
            )
            analyzer.prepare(ctx_id=-1, det_size=det_size)
            face_analyzer = analyzer
            logger.info("InsightFace FaceAnalysis engine loaded successfully.")
        except Exception as e:
            logger.warning(f"InsightFace initialization skipped: {e}. Falling back to standalone ONNX.")

        # 2. 단독 ONNX 모델 가중치 파일 로딩 시도 (InsightFace 실패 시)
        if face_analyzer is None:
            model_path = os.getenv("ARCFACE_MODEL_PATH", "models/mobilefacenet.onnx")
            if os.path.exists(model_path):
                try:
                    import onnxruntime as ort

                    logger.info(f"Loading standalone ArcFace ONNX model from {model_path}...")
                    onnx_session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
                    input_tensor_name = onnx_session.get_inputs()[0].name
                    output_tensor_name = onnx_session.get_outputs()[0].name
                    logger.warning(
                        "Standalone ONNX loaded without InsightFace face detector "
                        f"(Input: {input_tensor_name}, Output: {output_tensor_name})."
                    )
                except Exception as e:
                    logger.error(f"Failed to load ONNX model: {e}")
                    onnx_session = None
            else:
                logger.warning(f"ONNX model file not found at '{model_path}'.")

        yield
    finally:
        # 종료 시 세션 정리
        face_analyzer = None
        onnx_session = None
        input_tensor_name = None
        output_tensor_name = None
        inference_semaphore = None


app = FastAPI(
    title="Face Attendance AI Engine",
    description="Extracts 512-dim ArcFace embeddings for university kiosk attendance",
    version="1.2.0",
    lifespan=lifespan,
)


class EmbedResponse(BaseModel):
    success: bool
    embedding: Optional[List[float]] = None
    message: Optional[str] = None


@app.get("/health")
def health_check():
    model_loaded = face_analyzer is not None or onnx_session is not None
    mock_enabled = allow_mock_fallback()
    if face_analyzer is not None:
        engine = f"InsightFace ({get_model_pack()}: detection+recognition)"
    elif onnx_session is not None:
        engine = "ONNX Runtime"
    elif mock_enabled:
        engine = "Mock"
    else:
        engine = "Unavailable"

    return {
        "status": "UP" if (model_loaded or mock_enabled) else "DEGRADED",
        "service": "Face Attendance AI Engine (ArcFace 512d)",
        "engine": engine,
        "model_loaded": model_loaded,
        "mock_fallback_enabled": mock_enabled,
    }


@app.post("/embed", response_model=EmbedResponse)
async def extract_embedding(
    file: UploadFile = File(...),
    x_internal_secret: Optional[str] = Header(None, alias="X-Internal-Secret"),
):
    """
    단말기/백엔드가 전송한 얼굴 사진에서 512차원 정규화된 특징 벡터를 추출합니다.
    """
    # 보안 1: 내부 API 시크릿 검증 (상수 시간 비교로 타이밍 공격 방어)
    expected_secret = get_internal_secret()
    if expected_secret and not hmac.compare_digest(x_internal_secret or "", expected_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized internal AI service access",
        )

    # 보안 2: MIME 타입 유효성 검증
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=415, detail="Unsupported media type. Image required.")

    # 보안 3: 페이로드 크기 한도(5MB) 검증 (메모리 고갈 방어)
    image_bytes = await file.read()
    if len(image_bytes) == 0:
        return EmbedResponse(success=False, message="EMPTY_FILE")
    if len(image_bytes) > MAX_IMAGE_FILE_BYTES:
        raise HTTPException(status_code=413, detail="Image file exceeds 5MB size limit.")

    # CPU 바운드 이미지 디코딩·추론을 워커 스레드풀로 분리하고 세마포어로 동시 추론 수 제한
    if inference_semaphore is not None:
        async with inference_semaphore:
            return await run_in_threadpool(_process_image_and_embed, image_bytes)
    return await run_in_threadpool(_process_image_and_embed, image_bytes)


def _process_image_and_embed(image_bytes: bytes) -> EmbedResponse:
    # 보안 4: Decompression Bomb 방어 및 이미지 유효성 디코딩
    try:
        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        width, height = image.size
        if width > 4096 or height > 4096:
            return EmbedResponse(success=False, message="IMAGE_DIMENSION_TOO_LARGE")
    except Image.DecompressionBombError:
        logger.warning("Rejected malicious decompression bomb image attempt.")
        return EmbedResponse(success=False, message="DECOMPRESSION_BOMB_DETECTED")
    except Exception as e:
        logger.error(f"Image decode failed: {e}")
        return EmbedResponse(success=False, message="INVALID_IMAGE_FILE")

    # 1. InsightFace 엔진이 활성화된 경우: 얼굴 검출 후 화면 중앙 최근접 1명만 특징 벡터 추출(1회 추론 최적화)
    if face_analyzer is not None:
        try:
            # RGB -> BGR 변환 (OpenCV 없이 NumPy 슬라이싱으로 동일 결과 생성)
            bgr_img = np.array(image)[:, :, ::-1].copy()
            embedding, detected_faces = _extract_center_face_embedding(
                face_analyzer, bgr_img, width, height
            )
            if embedding is None:
                logger.info("No face detected in the image.")
                return EmbedResponse(success=False, message="NO_FACE_DETECTED")

            logger.info(
                f"InsightFace extracted 512d embedding (faces={detected_faces}, norm={np.linalg.norm(embedding):.4f})"
            )
            return EmbedResponse(success=True, embedding=embedding.tolist())
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"InsightFace inference failed: {e}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="AI face recognition inference failed.",
            )

    # 2. 단독 ONNX 세션이 로드된 경우 (ArcFace 표준 전처리 112x112 CHW)
    if onnx_session is not None:
        try:
            face_img = image.resize((112, 112))
            img_array = np.array(face_img, dtype=np.float32)
            img_array = (img_array - 127.5) / 128.0
            img_array = np.transpose(img_array, (2, 0, 1))  # (3, 112, 112)
            img_tensor = np.expand_dims(img_array, axis=0)  # (1, 3, 112, 112)

            result = onnx_session.run([output_tensor_name], {input_tensor_name: img_tensor})[0]
            embedding = _l2_normalize(result.flatten().astype(np.float32))
            logger.info(f"ONNX extracted 512d embedding (norm={np.linalg.norm(embedding):.4f})")
            return EmbedResponse(success=True, embedding=embedding.tolist())
        except Exception as e:
            logger.error(f"ONNX model inference failed: {e}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="AI ONNX inference failed.",
            )

    # 3. 모델 미로딩 시: 운영 기본값은 503 안전 실패, 명시적 개발 플래그일 때만 모의 해시 벡터 허용
    if not allow_mock_fallback():
        logger.error("No AI model loaded and AI_ALLOW_MOCK_FALLBACK is disabled.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI face recognition model is not loaded.",
        )

    embedding = _l2_normalize(_generate_mock_embedding(image_bytes))
    logger.warning(f"Mock fallback generated 512d embedding (norm={np.linalg.norm(embedding):.4f})")
    return EmbedResponse(success=True, embedding=embedding.tolist())


class _FallbackFace(dict):
    """경량 테스트 및 insightface 미설치 환경에서도 Face 속성을 지원하는 컨테이너."""

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        for key, value in kwargs.items():
            super().__setattr__(key, value)

    def __setattr__(self, name, value):
        super().__setattr__(name, value)
        super().__setitem__(name, value)

    def __getattr__(self, name):
        return None


def _create_face(bbox, kps, det_score: float):
    """InsightFace Face 인스턴스를 생성하고 미설치 환경에서는 호환 객체로 폴백합니다."""
    try:
        from insightface.app.common import Face

        return Face(bbox=bbox, kps=kps, det_score=det_score)
    except ImportError:
        return _FallbackFace(bbox=bbox, kps=kps, det_score=det_score)


def _center_distance_sq(bbox, img_cx: float, img_cy: float) -> float:
    face_cx = (float(bbox[0]) + float(bbox[2])) / 2.0
    face_cy = (float(bbox[1]) + float(bbox[3])) / 2.0
    return (face_cx - img_cx) ** 2 + (face_cy - img_cy) ** 2


def _extract_center_face_embedding(
    analyzer, bgr_img: np.ndarray, width: int, height: int
) -> Tuple[Optional[np.ndarray], int]:
    """얼굴 검출 후 화면 중앙 최근접 1개 얼굴만 선택해 특징 벡터 추출(1회)을 수행합니다."""
    img_cx, img_cy = width / 2.0, height / 2.0
    det_model = getattr(analyzer, "det_model", None)
    models = getattr(analyzer, "models", None)
    rec_model = models.get("recognition") if isinstance(models, dict) else None

    if det_model is not None and rec_model is not None:
        bboxes, kpss = det_model.detect(bgr_img, max_num=0, metric="default")
        if bboxes is None or len(bboxes) == 0:
            return None, 0

        best_idx = min(
            range(len(bboxes)),
            key=lambda i: _center_distance_sq(bboxes[i], img_cx, img_cy),
        )
        best_kps = kpss[best_idx] if kpss is not None else None
        best_score = float(bboxes[best_idx, 4]) if getattr(bboxes, "ndim", 1) == 2 and bboxes.shape[1] > 4 else 1.0
        best_face = _create_face(bbox=bboxes[best_idx, 0:4], kps=best_kps, det_score=best_score)

        rec_model.get(bgr_img, best_face)
        raw_emb = getattr(best_face, "embedding", None)
        if raw_emb is None and isinstance(best_face, dict):
            raw_emb = best_face.get("embedding")
        if raw_emb is None:
            raise RuntimeError("Recognition model returned empty embedding")

        return _l2_normalize(np.asarray(raw_emb, dtype=np.float32)), len(bboxes)

    # Fallback for mock analyzers implementing only .get(bgr_img)
    faces = analyzer.get(bgr_img)
    if not faces:
        return None, 0

    best_face = min(faces, key=lambda f: _center_distance_sq(f.bbox, img_cx, img_cy))
    return _l2_normalize(np.asarray(best_face.embedding, dtype=np.float32)), len(faces)


def _generate_mock_embedding(raw_bytes: bytes) -> np.ndarray:
    """개발/테스트 전용: 이미지 전체 SHA-256 해시 기반의 결정론적 512차원 벡터 생성."""
    hasher = hashlib.sha256(raw_bytes)
    seed = int.from_bytes(hasher.digest()[:8], byteorder="little", signed=False)
    rng = np.random.RandomState(seed % (2**31 - 1))
    return rng.randn(512).astype(np.float32)


def _l2_normalize(vector: np.ndarray) -> np.ndarray:
    norm = np.linalg.norm(vector)
    if norm > 0:
        return vector / norm
    return vector


if __name__ == "__main__":
    import uvicorn

    # 보안 5: 외부 임의 접근 차단을 위해 로컬 루프백(127.0.0.1) 기본 바인딩
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", 8000))
    logger.info(f"Starting Face Attendance AI Server on {host}:{port}...")
    uvicorn.run(app, host=host, port=port)
