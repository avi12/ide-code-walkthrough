using CodeWalkthrough.VisualStudio.Editor;
using CodeWalkthrough.VisualStudio.Host;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Services;
using CodeWalkthrough.VisualStudio.ToolWindows;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Commands;

/// <summary>What the commands act on.</summary>
internal sealed class CommandServices(
    JoinableTaskFactory joinableTaskFactory,
    HostProcess host,
    CommandState state,
    PromptCommands prompts,
    SelectionReader selection,
    SettingsFile settings,
    ToolWindowService toolWindows,
    BackgroundWork work)
{
    public JoinableTaskFactory JoinableTaskFactory { get; } = joinableTaskFactory;

    public HostProcess Host { get; } = host;

    public CommandState State { get; } = state;

    public PromptCommands Prompts { get; } = prompts;

    public SelectionReader Selection { get; } = selection;

    public SettingsFile Settings { get; } = settings;

    public ToolWindowService ToolWindows { get; } = toolWindows;

    public BackgroundWork Work { get; } = work;
}
