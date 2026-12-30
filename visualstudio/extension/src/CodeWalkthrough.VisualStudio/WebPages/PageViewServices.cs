using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Services;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>What every <see cref="PageView"/> shares.</summary>
internal sealed record PageViewServices(
    JoinableTaskFactory JoinableTaskFactory,
    WebViewEnvironment Environment,
    PageTheme Theme,
    ExternalBrowser Browser,
    BackgroundWork Work,
    OutputLog Log);
