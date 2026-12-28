using CodeWalkthrough.VisualStudio.Commands;
using CodeWalkthrough.VisualStudio.Editor;
using CodeWalkthrough.VisualStudio.Services;
using CodeWalkthrough.VisualStudio.ToolWindows;
using CodeWalkthrough.VisualStudio.WebPages;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Host;

/// <summary>Everything the host's messages are routed to.</summary>
internal sealed class HostRouterServices(
    JoinableTaskFactory joinableTaskFactory,
    PageChannels pages,
    ToolWindowService toolWindows,
    EditorPresenter editor,
    CommandState state,
    Notifier notifier,
    ExternalBrowser browser,
    SecretStore secrets)
{
    public JoinableTaskFactory JoinableTaskFactory { get; } = joinableTaskFactory;

    public PageChannels Pages { get; } = pages;

    public ToolWindowService ToolWindows { get; } = toolWindows;

    public EditorPresenter Editor { get; } = editor;

    public CommandState State { get; } = state;

    public Notifier Notifier { get; } = notifier;

    public ExternalBrowser Browser { get; } = browser;

    public SecretStore Secrets { get; } = secrets;
}
