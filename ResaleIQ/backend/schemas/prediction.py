from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    device_brand: str | None = Field(default=None, min_length=1, max_length=40)
    os: str | None = Field(default=None, min_length=1, max_length=30)
    screen_size: float | None = Field(default=None, gt=0, le=40)
    rear_camera_mp: float | None = Field(default=None, ge=0, le=300)
    front_camera_mp: float | None = Field(default=None, ge=0, le=100)
    internal_memory: float | None = Field(default=None, gt=0, le=10000)
    ram: float | None = Field(default=None, gt=0, le=512)
    battery: float | None = Field(default=None, gt=0, le=100000)
    weight: float | None = Field(default=None, gt=0, le=5000)
    release_year: int | None = Field(default=None, ge=2000, le=2026)
    days_used: int | None = Field(default=None, ge=0, le=10000)
    four_g: Literal["yes", "no"] | None = None
    five_g: Literal["yes", "no"] | None = None

    @model_validator(mode="before")
    @classmethod
    def require_at_least_one_feature(cls, values):
        if not isinstance(values, dict) or not any(value is not None for value in values.values()):
            raise ValueError("Provide at least one supported smartphone specification.")
        return values


class PredictionResponse(BaseModel):
    predicted_value: float
    unit: str
    input_specifications: dict[str, object]
    model_name: str
    limitations: list[str]
    percentile: float
    tier: str
    band_low_percentile: float
    band_high_percentile: float
    typical_error: float
    warnings: list[str] = []
