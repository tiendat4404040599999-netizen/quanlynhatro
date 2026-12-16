from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class PropertyBase(BaseModel):
    name: str = Field(min_length=2, max_length=200, examples=["Khu trọ Cầu Giấy"])
    address: str = Field(min_length=5, max_length=300, examples=["Số 42 Ngõ 165 Cầu Giấy, Hà Nội"])
    total_floors: int = Field(default=1, ge=1, le=100)
    bank_name: str | None = Field(default=None, max_length=100, examples=["Vietcombank"])
    bank_account_no: str | None = Field(default=None, max_length=50, examples=["0011004289102"])
    bank_account_name: str | None = Field(default=None, max_length=150, examples=["NGUYEN MINH QUAN"])
    bank_bin: str | None = Field(default=None, max_length=20, examples=["970436"])
    default_electricity_price: Decimal = Field(default=Decimal("3500.00"), ge=0)
    default_water_price: Decimal = Field(default=Decimal("25000.00"), ge=0)
    description: str | None = Field(default=None, max_length=2000)


class PropertyCreate(PropertyBase):
    pass


class PropertyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    address: str | None = Field(default=None, min_length=5, max_length=300)
    total_floors: int | None = Field(default=None, ge=1, le=100)
    bank_name: str | None = Field(default=None, max_length=100)
    bank_account_no: str | None = Field(default=None, max_length=50)
    bank_account_name: str | None = Field(default=None, max_length=150)
    bank_bin: str | None = Field(default=None, max_length=20)
    default_electricity_price: Decimal | None = Field(default=None, ge=0)
    default_water_price: Decimal | None = Field(default=None, ge=0)
    description: str | None = Field(default=None, max_length=2000)


class PropertyOut(PropertyBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    total_rooms: int = 0
    occupied_rooms: int = 0
    available_rooms: int = 0
    maintenance_rooms: int = 0
    reserved_rooms: int = 0
    created_at: datetime
    updated_at: datetime
