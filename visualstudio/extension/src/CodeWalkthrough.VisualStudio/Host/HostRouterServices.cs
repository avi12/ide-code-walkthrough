using CodeWalkthrough.VisualStudio.Commands;
using CodeWalkthrough.VisualStudio.Editor;
using CodeWalkthrough.VisualStudio.Services;
using CodeWalkthrough.VisualStudio.ToolWindows;
using CodeWalkthrough.VisualStudio.WebPages;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Host;

/// <summary>Everything the host's messages are routed to.</summary>
internal sealed class HostRouterServices
{
    public HostRouterServices(
        JoinableTaskFactory joinableTaskFactory,
        PageChannels pages,
        ToolWindowService toolWindows,
        EditorPresenter editor,
        CommandState state,
        Notifier notifier,
        ExternalBrowser browser,
        SecretStore secrets)
    {
        JoinableTaskFactory = joinableTaskFactory;
        Pages = pages;
        ToolWindows = toolWindows;
        Editor = editor;
        State = state;
        Notifier = notifier;
        Browser = browser;
        Secrets = secrets;
    }

    public JoinableTaskFactory JoinableTaskFactory { get; }

    public PageChannels Pages { get; }

    public ToolWindowService ToolWindows { get; }

    public EditorPresenter Editor { get; }

    public CommandState State { get; }

    public Notifier Notifier { get; }

    public ExternalBrowser Browser { get; }

    public SecretStore Secrets { get; }
}
