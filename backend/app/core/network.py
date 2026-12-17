"""Find this laptop's address on the local network. Works without internet."""

import socket


def local_addresses() -> list[str]:
    """IPv4 addresses phones on the same Wi-Fi could use, best guess first."""
    found: list[str] = []
    # "Connecting" a UDP socket sends nothing; it only asks which network
    # card would be used.
    for target in ("10.255.255.255", "192.168.255.255"):
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            try:
                probe.connect((target, 1))
                found.append(probe.getsockname()[0])
            except OSError:
                pass
    try:
        found.extend(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    usable = [
        ip
        for ip in dict.fromkeys(found)
        if not ip.startswith(("127.", "169.254.", "0."))
    ]
    return usable
