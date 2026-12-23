"""Print Railway-ready VAPID values without writing private keys to the repo."""

import base64

from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid


def b64url(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


vapid = Vapid()
vapid.generate_keys()

private_der = vapid.private_key.private_bytes(
    encoding=serialization.Encoding.DER,
    format=serialization.PrivateFormat.PKCS8,
    encryption_algorithm=serialization.NoEncryption(),
)
public_point = vapid.public_key.public_bytes(
    encoding=serialization.Encoding.X962,
    format=serialization.PublicFormat.UncompressedPoint,
)

print(f"VAPID_PUBLIC_KEY={b64url(public_point)}")
print(f"VAPID_PRIVATE_KEY={b64url(private_der)}")
