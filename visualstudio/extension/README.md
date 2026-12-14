# Code Walkthrough for Visual Studio (the C# half)

The VSIX that brings Code Walkthrough to Visual Studio 2022 and 2026 (amd64 and arm64). Everything that is Visual
Studio lives here: commands and keys, the Chat and Step tool windows (WebView2), the editor highlight, the theme,
secrets and dialogs. The walkthrough itself runs in the TypeScript host (`../host`), spoken to over stdin and stdout
as described in `../PROTOCOL.md`.

## Layout

- `src/CodeWalkthrough.Core/` - pure logic, `netstandard2.0`: the JSON-lines connection and request ids, the protocol
  names and params, the theme-variable table and the CSS/script it builds, the `ask` selection, URL checks, storage
  paths and the install layout
- `src/CodeWalkthrough.VisualStudio/` - the VSIX, a classic VSSDK project (`net48`). It compiles the Core sources in,
  so the extension ships one assembly
  - `Commands/`, `Localization/` - the Tools > Code Walkthrough menu (`CodeWalkthrough.vsct` is generated from `Localization/CodeWalkthrough.template.vsct`), View > Other Windows entries and keys
  - `Localization/` - every user-visible string, generated from the shared catalog (`docs/i18n.md`): `bun run i18n:generate` in `../host`
  - `WebPages/`, `ToolWindows/`, `Shell/` - WebView2 pages served from `https://code-walkthrough.local/`
  - `Editor/` - preview-tab opening, whole-line highlight adornment and its two Fonts and Colors entries
  - `Host/` - starts, restarts and stops `host\CodeWalkthroughHost.exe`, and routes its messages
  - `Services/` - DPAPI secrets, notifications, the browser, solution events, the settings file
- `test/CodeWalkthrough.Core.Tests/` - xunit tests of the Core library (`net10.0`)
- `CodeWalkthrough.slnx` - Core and its tests, for `dotnet build` / `dotnet test` (the VSIX needs the full MSBuild)

## Build

Prerequisites: the Visual Studio Build Tools (MSBuild 17 or 18) and the .NET 10 SDK. Visual Studio itself is not
needed to build.

1. Build the pages: `bun run build:vscode` from the repository root (fills `vscode/out/pages`)
2. Build the host: see `../host` (fills `visualstudio/host/dist/CodeWalkthroughHost.exe`). Without it the VSIX still
   builds, with a warning, and ships no host
3. Build the VSIX:

   ```powershell
   & "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\MSBuild\Current\Bin\MSBuild.exe" /restore src\CodeWalkthrough.VisualStudio\CodeWalkthrough.VisualStudio.csproj
   ```

   Output: `src\CodeWalkthrough.VisualStudio\bin\Release\CodeWalkthrough.VisualStudio.vsix`

4. Test the Core library: `dotnet test CodeWalkthrough.slnx`

## Install

Double-click the `.vsix` (or run `VSIXInstaller.exe <path to the .vsix>`) with Visual Studio closed, then start
Visual Studio. The commands are under Tools > Code Walkthrough; Ask is Ctrl+Alt+Shift+W, Next and Previous are
Ctrl+Alt+Shift+] and Ctrl+Alt+Shift+[. Settings live in `%APPDATA%\CodeWalkthrough\settings.json` (Tools > Code
Walkthrough > Open Settings), and the host's log in the "Code Walkthrough" Output pane.
