import torch
from chronos import BaseChronosPipeline

from config import MODEL_NAME


# This runs one time, when the server starts up (because
# "pipeline" below only gets created the first time this file
# is imported). Every request then reuses the same loaded
# model instead of reloading it every time — that's what
# API requests use this loaded model.

print("Loading Chronos-Bolt model...")

pipeline = BaseChronosPipeline.from_pretrained(
    MODEL_NAME,
    device_map="cpu",
    dtype=torch.float32
)

print("Model loaded successfully!")
