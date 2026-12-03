from nacl.exceptions import BadSignatureError
from nacl.exceptions import ValueError as ErroChave
from nacl.signing import VerifyKey


def assinatura_valida(chave_publica: str, assinatura: str, carimbo: str, corpo: bytes) -> bool:
    """
    O Discord assina cada chamada com Ed25519 sobre carimbo + corpo. Sem conferir, qualquer um
    poderia mandar comandos se passando por ele; e o Discord recusa a URL de quem não confere.
    """
    try:
        VerifyKey(bytes.fromhex(chave_publica)).verify(
            carimbo.encode() + corpo, bytes.fromhex(assinatura)
        )
    except (BadSignatureError, ErroChave, ValueError):
        return False
    return True
