"""Make release/Nnwom-Setup-<version>.exe.

    .venv\\Scripts\\python.exe packaging\\build.py

Needs the packages in backend/requirements-build.txt, the speech model (run
install-listening.bat once) and Inno Setup 6. Only the program, three
public-domain hymns and the speech model go in: never this laptop's songs,
pictures or settings.
"""

import hashlib
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
PREPARED = BUILD / "prepared"
MODEL = ROOT / "data" / "models" / "whisper-base"
# Public domain only: the setup file is shared with other churches.
HYMNS = (
    "amazing-grace.txt",
    "blessed-assurance.txt",
    "crown-him-with-many-crowns.txt",
    "down-by-the-riverside.txt",
    "holy-holy-holy.txt",
    "it-is-well-with-my-soul.txt",
    "jesus-loves-me.txt",
    "rock-of-ages.txt",
    "swing-low-sweet-chariot.txt",
    "there-is-a-fountain.txt",
    "to-god-be-the-glory.txt",
    "wade-in-the-water.txt",
    "what-a-friend-we-have-in-jesus.txt",
    "when-i-survey-the-wondrous-cross.txt",
    "when-the-saints-go-marching-in.txt",
)
PRIVATE = (".db", ".db-wal", ".db-shm", ".log")


def version() -> str:
    text = (ROOT / "backend" / "app" / "__init__.py").read_text(encoding="utf-8")
    return re.search(r'__version__ = "([\d.]+)"', text).group(1)


def version_resource(number: str) -> str:
    """What Windows shows in the program's properties."""
    four = tuple(int(part) for part in (number + ".0.0.0").split(".")[:4])
    details = {
        "CompanyName": "Nnwom",
        "FileDescription": "Nnwom",
        "FileVersion": number,
        "ProductName": "Nnwom",
        "ProductVersion": number,
        "OriginalFilename": "Nnwom.exe",
    }
    strings = ", ".join(f"StringStruct({k!r}, {v!r})" for k, v in details.items())
    return (
        f"VSVersionInfo(ffi=FixedFileInfo(filevers={four}, prodvers={four}),\n"
        f"  kids=[StringFileInfo([StringTable('040904B0', [{strings}])]),\n"
        "  VarFileInfo([VarStruct('Translation', [1033, 1200])])])\n"
    )


def prepare(number: str) -> None:
    if not (MODEL / "model.bin").is_file():
        sys.exit("The speech model is missing. Run install-listening.bat first.")
    shutil.rmtree(PREPARED, ignore_errors=True)
    (PREPARED / "seed").mkdir(parents=True)
    for name in HYMNS:
        shutil.copy2(ROOT / "data" / "seed" / name, PREPARED / "seed" / name)
    shutil.copytree(ROOT / "data" / "backgrounds", PREPARED / "backgrounds")
    (PREPARED / "catalog").mkdir()
    shutil.copy2(
        ROOT / "data" / "catalog" / "gospel.csv", PREPARED / "catalog" / "gospel.csv"
    )
    target = PREPARED / "models" / MODEL.name
    target.mkdir(parents=True)
    for file in MODEL.iterdir():
        if file.is_file():
            shutil.copy2(file, target / file.name)
    (PREPARED / "version.txt").write_text(version_resource(number), encoding="utf-8")


def pack() -> Path:
    subprocess.run(
        [
            sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean",
            "--log-level", "WARN",
            "--distpath", str(BUILD / "dist"),
            "--workpath", str(BUILD / "work"),
            str(ROOT / "packaging" / "nnwom.spec"),
        ],
        check=True,
        cwd=ROOT,
    )  # fmt: skip
    folder = BUILD / "dist" / "Nnwom"
    private = [p for p in folder.rglob("*") if p.name.lower().endswith(PRIVATE)]
    if private:
        sys.exit(f"Stopped: private files would be shared: {private[:5]}")
    return folder


def find_compiler() -> Path:
    places = [shutil.which("ISCC")]
    for variable in ("LOCALAPPDATA", "PROGRAMFILES(X86)", "PROGRAMFILES"):
        root = os.environ.get(variable, "")
        sub = "Programs" if variable == "LOCALAPPDATA" else ""
        places.append(str(Path(root) / sub / "Inno Setup 6" / "ISCC.exe"))
    for place in places:
        if place and Path(place).is_file():
            return Path(place)
    sys.exit("Inno Setup 6 was not found. Get it from https://jrsoftware.org/isdl.php")


def megabytes(size: int) -> str:
    return f"{size / 1024**2:,.0f} MB"


def main() -> None:
    number = version()
    compiler = find_compiler()
    print(f"Building Nnwom {number} ...", flush=True)
    prepare(number)
    folder = pack()
    size = sum(p.stat().st_size for p in folder.rglob("*") if p.is_file())
    print(f"Program folder: {folder} ({megabytes(size)})", flush=True)
    print("Making the Setup file (a few minutes) ...", flush=True)
    subprocess.run(
        [
            str(compiler),
            "/Qp",
            f"/DVersion={number}",
            str(ROOT / "packaging" / "installer.iss"),
        ],
        check=True,
    )
    setup = ROOT / "release" / f"Nnwom-Setup-{number}.exe"
    digest = hashlib.sha256(setup.read_bytes()).hexdigest()
    (setup.parent / f"{setup.name}.sha256").write_text(f"{digest}  {setup.name}\n")
    print(f"Done: {setup} ({megabytes(setup.stat().st_size)})")


if __name__ == "__main__":
    main()
