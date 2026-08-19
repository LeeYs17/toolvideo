from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class EditAction(BaseModel):
    type: Literal['trim', 'scale', 'crop', 'filter']
    clipId: str
    start: float
    duration: float | None = None
    params: dict[str, str | int | bool] | None = None


class EditPlan(BaseModel):
    planId: str
    projectId: str
    outputName: str
    outputDir: str
    actions: list[EditAction] = Field(..., min_length=1)
