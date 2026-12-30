using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.TextManager.Interop;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>The Visual Studio services the editor side reads, resolved once by the package.</summary>
internal sealed record EditorServices(
    IVsEditorAdaptersFactoryService Adapters,
    IVsUIShellOpenDocument OpenDocument,
    IVsMonitorSelection MonitorSelection,
    IVsTextManager TextManager);
