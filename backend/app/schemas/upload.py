from typing import Literal

from pydantic import BaseModel

UploadFolder = Literal[
    "general",
    "avatars",
    "properties",
    "rooms",
    "assets",
    "meters",
    "payments",
    "tickets",
    "cccd",
]


class UploadFileOut(BaseModel):
    filename: str
    original_filename: str
    folder: UploadFolder
    content_type: str
    size_bytes: int
    url: str
