#!/usr/bin/env python3
"""tools/oracle/world_runner.py — start the reference world emulator on
127.0.0.1 (broker 8372, game 8370) and log every connection to stdout.

The emulator's source lives OUTSIDE the repository (MJOLNIR_REFS_DIR).  The
R4 harness creates a temporary working directory containing an unmodified
copy of broker/gameserver logic with a minimal compatibility shim for the
emulator's one external import (Crypto.Cipher.AES) backed by the installed
`cryptography` package, then runs this script with that directory as cwd.

Nothing here is original game content; it only starts the third-party
emulator and reports the host/ports and connection log.
"""

import sys
import os
import time
import threading

# The temporary working directory holds broker.py, gameserver.py,
# emucrypto.py and the data JSON files.  It is passed as cwd.
sys.path.insert(0, os.getcwd())

from broker import BrokerServer, ServerOption  # noqa: E402
from gameserver import FunctionRestrict, GameServer, User  # noqa: E402


def main():
    world_session = []
    world_room = []
    world_user = User.get_users()
    broker_options = [
        ServerOption("Python Emulator", "Avatar ON", "127.0.0.1", 8370, 0, 20, True)
    ]
    enabled = [
        FunctionRestrict.EFFECT_THOR,
        FunctionRestrict.EFFECT_FORCE,
        FunctionRestrict.EFFECT_MOON,
        FunctionRestrict.EFFECT_LIGHTNING,
        FunctionRestrict.AVATAR_ENABLED,
    ]
    broker = BrokerServer("127.0.0.1", 8372, broker_options, world_session)
    game = GameServer("127.0.0.1", 8370, world_session, world_room, world_user)
    game.gs_funcrestrict = FunctionRestrict.get_function_value(enabled)
    threading.Thread(target=broker.listen, daemon=True).start()
    threading.Thread(target=game.listen, daemon=True).start()
    print("WORLD READY broker=127.0.0.1:8372 game=127.0.0.1:8370", flush=True)
    while True:
        time.sleep(1)


if __name__ == "__main__":
    main()
