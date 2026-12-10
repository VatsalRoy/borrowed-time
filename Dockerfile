# Borrowed Time API for a Hugging Face Docker Space (also runs on Render / Cloud Run).
# Lean image: onnxruntime + FastAPI, no torch, no pandas.
FROM python:3.13-slim

# Hugging Face runs containers as user id 1000
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    BT_BUNDLE=bundle \
    BT_DEMO=1 \
    BT_DEMO_DATA=/home/user/app/data
WORKDIR $HOME/app

COPY --chown=user requirements-serve.txt .
RUN pip install --no-cache-dir --user -r requirements-serve.txt

COPY --chown=user borrowed_time/ borrowed_time/
COPY --chown=user bundle/ bundle/
# NASA test engines for demo mode, fetched at build time (not committed to git)
RUN python -m borrowed_time.demo --download data

EXPOSE 7860
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:7860/health')"
CMD ["uvicorn", "borrowed_time.api:create_app_from_env", "--factory", "--host", "0.0.0.0", "--port", "7860"]