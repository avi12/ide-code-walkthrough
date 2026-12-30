using CodeWalkthrough.VisualStudio.Editor;
using CodeWalkthrough.VisualStudio.Host;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Services;
using CodeWalkthrough.VisualStudio.ToolWindows;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Commands;

/// <summary>What the commands act on.</summary>
internal sealed record CommandServices(
    JoinableTaskFactory JoinableTaskFactory,
    HostProcess Host,
    CommandState State,
    PromptCommands Prompts,
    SelectionReader Selection,
    SettingsFile Settings,
    ToolWindowService ToolWindows,
    BackgroundWork Work);
