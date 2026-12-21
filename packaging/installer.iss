; The Setup program (Inno Setup). Built by packaging/build.py.
; It installs for one Windows user, so no administrator password is needed.
; Songs live in %LOCALAPPDATA%\Nnwom and are kept when Nnwom is updated or removed.

#ifndef Version
  #define Version "1.18.2"
#endif

[Setup]
AppId={{8C0F2E2B-5E3C-4D55-9E0B-3E0F7A1C9B41}
AppName=Nnwom
AppVersion={#Version}
AppVerName=Nnwom {#Version}
AppPublisher=Nnwom
VersionInfoVersion={#Version}
DefaultDirName={autopf}\Nnwom
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
; Setup asks to close Nnwom if it is running.
AppMutex=NnwomApp
OutputDir=..\release
OutputBaseFilename=Nnwom-Setup-{#Version}
SetupIconFile=nnwom.ico
UninstallDisplayIcon={app}\Nnwom.exe
UninstallDisplayName=Nnwom
WizardStyle=modern
ChangesAssociations=yes
Compression=lzma2/normal
SolidCompression=yes

[Tasks]
Name: "desktopicon"; Description: "Put a Nnwom icon on the desktop"

[InstallDelete]
; Files left over from an older version.
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "..\build\dist\Nnwom\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Nnwom"; Filename: "{app}\Nnwom.exe"
Name: "{autoprograms}\Nnwom songs and backups"; Filename: "{localappdata}\Nnwom"
Name: "{autodesktop}\Nnwom"; Filename: "{app}\Nnwom.exe"; Tasks: desktopicon

[Registry]
; A double-clicked .nnwom schedule opens in Nnwom.
Root: HKCU; Subkey: "Software\Classes\.nnwom"; ValueType: string; ValueName: ""; ValueData: "Nnwom.Schedule"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Classes\Nnwom.Schedule"; ValueType: string; ValueName: ""; ValueData: "Nnwom schedule"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Nnwom.Schedule\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\Nnwom.exe,0"
Root: HKCU; Subkey: "Software\Classes\Nnwom.Schedule\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\Nnwom.exe"" ""%1"""
; A double-clicked .nnwomsongs file adds its songs.
Root: HKCU; Subkey: "Software\Classes\.nnwomsongs"; ValueType: string; ValueName: ""; ValueData: "Nnwom.Songs"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Classes\Nnwom.Songs"; ValueType: string; ValueName: ""; ValueData: "Nnwom songs"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Nnwom.Songs\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\Nnwom.exe,0"
Root: HKCU; Subkey: "Software\Classes\Nnwom.Songs\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\Nnwom.exe"" ""%1"""

[Run]
Filename: "{app}\Nnwom.exe"; Description: "Open Nnwom"; Flags: nowait postinstall skipifsilent
