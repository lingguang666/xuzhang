"""Count the replay's synthetic messages locally with tiktoken.

The optional --tokens run may download the public o200k_base vocabulary once.
No request or response strings are sent to an external service.
"""
import json
import os
from pathlib import Path
import sys

import tiktoken

os.environ.setdefault(
    "TIKTOKEN_CACHE_DIR",
    str(Path(__file__).resolve().parents[1] / ".build" / "tiktoken-cache"),
)
encoding = tiktoken.get_encoding("o200k_base")
print(json.dumps([len(encoding.encode_ordinary(text)) for text in json.load(sys.stdin)]))
