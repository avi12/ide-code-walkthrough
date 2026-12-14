using CodeWalkthrough.VisualStudio.Editor;
using CodeWalkthrough.VisualStudio.Host;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Services;
using CodeWalkthrough.VisualStudio.ToolWindows;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Commands;

/// <summary>What the commands act on.</summary>
internal sealed class CommandServices
{
    public CommandServices(
        JoinableTaskFactory joinableTaskFactory,
        HostProcess host,
        CommandState state,
        PromptCommands prompts,
        SelectionReader selection,
        SettingsFile settings,
        ToolWindowService toolWindows,
        BackgroundWork work)
    {
        JoinableTaskFactory = joinableTaskFactory;
        Host = host;
        State = state;
        Prompts = prompts;
        Selection = selection;
        Settings = settings;
        ToolWindows = toolWindows;
        Work = work;
    }

    public JoinableTaskFactory JoinableTaskFactory { get; }

    public HostProcess Host { get; }

    public CommandState State { get; }

    public PromptCommands Prompts { get; }

    public SelectionReader Selection { get; }

    public SettingsFile Settings { get; }

    public ToolWindowService ToolWindows { get; }

    public BackgroundWork Work { get; }
}
