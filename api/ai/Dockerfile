# Lightweight Dockerfile for Face Attendance AI Inference Sidecar (InsightFace >=2.1 buffalo_l + ONNX Runtime CPU)
FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    INSIGHTFACE_HOME=/opt/insightface \
    AI_MODEL_PACK=buffalo_l \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    TZ=Asia/Seoul

WORKDIR /app

# OpenCV/ONNX Runtime 실행에 필요한 최소 공유 라이브러리 설치 및 비루트 사용자 생성
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --shell /bin/bash appuser

COPY requirements.txt /tmp/requirements.txt

# insightface>=2.1 전이 의존성(opencv-python) 대신 headless 바이너리 유지로 X11 의존·바이너리 충돌 방지
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r /tmp/requirements.txt && \
    pip uninstall -y opencv-python && \
    pip install --no-cache-dir --force-reinstall --no-deps "opencv-python-headless>=4.8.0" && \
    rm -f /tmp/requirements.txt

# buffalo_l 가중치 사전 다운로드 후 detection·recognition 외 미사용 모델 제거 및 오프라인 로딩 검증
RUN python -c "from insightface.app import FaceAnalysis; FaceAnalysis(name='buffalo_l', root='/opt/insightface', allowed_modules=['detection', 'recognition'], providers=['CPUExecutionProvider'])" && \
    rm -f /opt/insightface/models/buffalo_l.zip \
          /opt/insightface/models/buffalo_l/2d106det.onnx \
          /opt/insightface/models/buffalo_l/1k3d68.onnx \
          /opt/insightface/models/buffalo_l/genderage.onnx && \
    python -c "from pathlib import Path; from insightface.app import FaceAnalysis; a = FaceAnalysis(name='buffalo_l', root='/opt/insightface', allowed_modules=['detection', 'recognition'], providers=['CPUExecutionProvider']); a.prepare(ctx_id=-1, det_size=(640, 640)); assert set(a.models.keys()) == {'detection', 'recognition'}, a.models.keys(); files = sorted(p.name for p in Path('/opt/insightface/models/buffalo_l').iterdir()); assert files == ['det_10g.onnx', 'w600k_r50.onnx'], files; print('Verified prebaked buffalo_l models:', files)"

COPY app.py /app/app.py

RUN chown -R appuser:appuser /app /opt/insightface

USER appuser

EXPOSE 8000

# 모델 중복 로딩으로 인한 RAM 2배 증가 방지를 위해 반드시 단일 워커(--workers 1) 유지
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
