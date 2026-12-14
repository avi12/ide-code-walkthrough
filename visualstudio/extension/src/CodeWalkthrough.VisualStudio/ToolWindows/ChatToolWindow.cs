using System.Runtime.InteropServices;
using CodeWalkthrough.VisualStudio.Infrastructure;

namespace CodeWalkthrough.VisualStudio.ToolWindows;

/// <summary>The Chat page's tool window.</summary>
[Guid(PackageGuids.ChatToolWindowString)]
internal sealed class ChatToolWindow : PageToolWindow
{
    public ChatToolWindow(object view)
        : base(view, ProductText.ChatCaption)
    {
    }
}
