using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.TextManager.Interop;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>The Visual Studio services the editor side reads, resolved once by the package.</summary>
internal sealed class EditorServices
{
    public EditorServices(
        IVsEditorAdaptersFactoryService adapters,
        IVsUIShellOpenDocument openDocument,
        IVsMonitorSelection monitorSelection,
        IVsTextManager textManager)
    {
        Adapters = adapters;
        OpenDocument = openDocument;
        MonitorSelection = monitorSelection;
        TextManager = textManager;
    }

    public IVsEditorAdaptersFactoryService Adapters { get; }

    public IVsUIShellOpenDocument OpenDocument { get; }

    public IVsMonitorSelection MonitorSelection { get; }

    public IVsTextManager TextManager { get; }
}
