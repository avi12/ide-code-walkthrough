using System.Runtime.InteropServices;
using CodeWalkthrough.VisualStudio.Localization;

namespace CodeWalkthrough.VisualStudio.ToolWindows;

/// <summary>The Chat page's tool window.</summary>
[Guid(PackageGuids.ChatToolWindowString)]
internal sealed class ChatToolWindow(object view) : PageToolWindow(view, Text.WindowChat);
