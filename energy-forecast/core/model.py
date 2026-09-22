import torch
from chronos import BaseChronosPipeline

from config import MODEL_NAME


print("Loading Chronos-Bolt model...")

pipeline = BaseChronosPipeline.from_pretrained(
    MODEL_NAME,
    device_map="cpu",
    dtype=torch.float32
)

print("Model loaded successfully!")
