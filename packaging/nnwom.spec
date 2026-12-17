# How PyInstaller packs Nnwom into one folder with Nnwom.exe in it.
# Run through packaging/build.py, which prepares the build folder first.

from pathlib import Path

from PyInstaller.utils.hooks import collect_all, collect_submodules

ROOT = Path(SPECPATH).parent
PREPARED = ROOT / "build" / "prepared"

datas = [
    (str(ROOT / "frontend"), "frontend"),
    (str(PREPARED / "seed"), "seed"),
    (str(PREPARED / "backgrounds"), "backgrounds"),
    (str(PREPARED / "catalog"), "catalog"),
    (str(PREPARED / "models"), "models"),
]
binaries = []
hidden = collect_submodules("uvicorn") + collect_submodules("websockets")
for package in ("faster_whisper", "ctranslate2"):
    more_datas, more_binaries, more_hidden = collect_all(package)
    datas += more_datas
    binaries += more_binaries
    hidden += more_hidden

analysis = Analysis(
    [str(ROOT / "packaging" / "nnwom_app.py")],
    pathex=[str(ROOT / "backend")],
    binaries=binaries,
    datas=datas,
    hiddenimports=hidden,
    # onnxruntime only serves Whisper's voice filter, which Nnwom turns off;
    # hf_xet only speeds up downloads, and the model is already inside.
    excludes=["pytest", "tkinter", "ruff", "onnxruntime", "hf_xet"],
)
program = EXE(
    PYZ(analysis.pure),
    analysis.scripts,
    [],
    exclude_binaries=True,
    name="Nnwom",
    console=False,  # no black window
    icon=str(ROOT / "packaging" / "nnwom.ico"),
    version=str(PREPARED / "version.txt"),
    upx=False,  # packed programs are often mistaken for viruses
)
COLLECT(program, analysis.binaries, analysis.datas, name="Nnwom", upx=False)
