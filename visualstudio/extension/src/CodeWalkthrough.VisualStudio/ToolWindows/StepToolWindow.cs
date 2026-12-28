using System.Runtime.InteropServices;
using CodeWalkthrough.VisualStudio.Localization;

namespace CodeWalkthrough.VisualStudio.ToolWindows;

/// <summary>The Step page's tool window.</summary>
[Guid(PackageGuids.StepToolWindowString)]
internal sealed class StepToolWindow(object view) : PageToolWindow(view, Text.WindowStep);
