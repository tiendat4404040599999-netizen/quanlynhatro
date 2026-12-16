from decimal import Decimal, ROUND_HALF_UP
from urllib.parse import quote


def build_vietqr_url(
    *,
    bank_bin: str | None,
    bank_account_no: str | None,
    bank_account_name: str | None,
    amount: Decimal,
    invoice_code: str,
) -> str | None:
    """Build standard VietQR compact2 image URL from property bank configuration."""
    if not bank_bin or not bank_account_no:
        return None

    rounded_amount = int(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    encoded_info = quote(invoice_code.strip())
    encoded_name = quote((bank_account_name or "").strip())
    return (
        f"https://img.vietqr.io/image/{bank_bin.strip()}-{bank_account_no.strip()}-compact2.png"
        f"?amount={rounded_amount}&addInfo={encoded_info}&accountName={encoded_name}"
    )
