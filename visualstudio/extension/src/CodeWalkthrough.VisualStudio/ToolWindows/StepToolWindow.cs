using System.Runtime.InteropServices;
using CodeWalkthrough.VisualStudio.Infrastructure;

namespace CodeWalkthrough.VisualStudio.ToolWindows;

/// <summary>The Step page's tool window.</summary>
[Guid(PackageGuids.StepToolWindowString)]
internal sealed class StepToolWindow : PageToolWindow
{
    public StepToolWindow(object view)
        : base(view, ProductText.StepCaption)
    {
    }
}
