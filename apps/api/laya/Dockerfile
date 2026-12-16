# Laya System-1 decision container for Cloudflare Containers.
# Stage 1 installs target-arch wheels with pip --platform and pre-fetches the
# pinned multilingual checkpoint so Stage 2 runs with zero RUN instructions and
# zero QEMU emulation when building linux/amd64 from an arm64 host.

FROM --platform=$BUILDPLATFORM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS builder
ARG TARGETARCH
ENV HF_HOME=/opt/laya-cache \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN set -eux; \
    case "${TARGETARCH}" in \
      amd64) arch="x86_64" ;; \
      arm64) arch="aarch64" ;; \
      *) echo "Unsupported TARGETARCH: ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    pip install --no-cache-dir --no-compile --target /opt/laya-pkgs \
      --platform "manylinux_2_28_${arch}" \
      --platform "manylinux2014_${arch}" \
      --platform "manylinux_2_17_${arch}" \
      --platform "linux_${arch}" \
      --python-version 3.12 --implementation cp --abi cp312 --only-binary=:all: \
      --index-url https://pypi.org/simple \
      --extra-index-url https://download.pytorch.org/whl/cpu \
      "torch==2.9.1+cpu" "laya[serve]==0.6.0"; \
    test ! -d /opt/laya-pkgs/nvidia; \
    find /opt/laya-pkgs -name "*.pyc" -delete

RUN pip install --no-cache-dir "huggingface_hub>=0.30,<3.0" && \
    python - <<'PY'
import json
import pathlib
from huggingface_hub import snapshot_download

snap = snapshot_download(
    "convaiinnovations/laya",
    revision="55cf4c4ebb4ebe31b2550e8bdf3bd21b99753851",
    allow_patterns=[
        "multilingual/rl_agent_config.json",
        "multilingual/model.safetensors",
        "multilingual/tokenizer/*",
        "multilingual/encoder/*",
    ],
)
cfg = pathlib.Path(snap) / "multilingual" / "tokenizer" / "tokenizer_config.json"
if cfg.exists():
    data = json.loads(cfg.read_text())
    changed = False
    if data.get("tokenizer_class") in (None, "TokenizersBackend"):
        data["tokenizer_class"] = "PreTrainedTokenizerFast"
        data.pop("backend", None)
        data.pop("is_local", None)
        changed = True
    if isinstance(data.get("extra_special_tokens"), list):
        data["extra_special_tokens"] = {
            f"extra_{i}": t for i, t in enumerate(data["extra_special_tokens"])
        }
        changed = True
    if changed:
        cfg.unlink()
        cfg.write_text(json.dumps(data, indent=2))
PY

FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
COPY --from=builder --chown=65532:65532 /opt/laya-pkgs /opt/laya-pkgs
COPY --from=builder --chown=65532:65532 /opt/laya-cache /app/cache
COPY --chown=65532:65532 entrypoint.py /app/entrypoint.py

ENV PYTHONPATH=/opt/laya-pkgs \
    HF_HOME=/app/cache \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    LAYA_HOST=0.0.0.0 \
    LAYA_PORT=8000 \
    LAYA_DEVICE=cpu \
    LAYA_PRELOAD=1 \
    LAYA_MODELS=multilingual \
    LAYA_DEFAULT_MODEL=multilingual \
    LAYA_REVISION=reviewed \
    LAYA_VEGA_DEFAULT=0 \
    LAYA_MAX_LOADED=1 \
    LAYA_THREADS=1 \
    LAYA_LOG_LEVEL=warning \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

USER 65532:65532
EXPOSE 8000
CMD ["python", "/app/entrypoint.py"]
