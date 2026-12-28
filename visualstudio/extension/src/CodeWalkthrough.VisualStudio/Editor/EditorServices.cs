using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.TextManager.Interop;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>The Visual Studio services the editor side reads, resolved once by the package.</summary>
internal sealed class EditorServices(
    IVsEditorAdaptersFactoryService adapters,
    IVsUIShellOpenDocument openDocument,
    IVsMonitorSelection monitorSelection,
    IVsTextManager textManager)
{
    public IVsEditorAdaptersFactoryService Adapters { get; } = adapters;

    public IVsUIShellOpenDocument OpenDocument { get; } = openDocument;

    public IVsMonitorSelection MonitorSelection { get; } = monitorSelection;

    public IVsTextManager TextManager { get; } = textManager;
}
