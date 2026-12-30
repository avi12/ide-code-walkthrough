using CodeWalkthrough.VisualStudio.Commands;
using CodeWalkthrough.VisualStudio.Editor;
using CodeWalkthrough.VisualStudio.Services;
using CodeWalkthrough.VisualStudio.ToolWindows;
using CodeWalkthrough.VisualStudio.WebPages;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Host;

/// <summary>Everything the host's messages are routed to.</summary>
internal sealed record HostRouterServices(
    JoinableTaskFactory JoinableTaskFactory,
    PageChannels Pages,
    ToolWindowService ToolWindows,
    EditorPresenter Editor,
    CommandState State,
    Notifier Notifier,
    ExternalBrowser Browser,
    SecretStore Secrets);
