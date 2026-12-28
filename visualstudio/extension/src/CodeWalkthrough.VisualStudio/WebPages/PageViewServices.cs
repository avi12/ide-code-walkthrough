using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Services;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>What every <see cref="PageView"/> shares.</summary>
internal sealed class PageViewServices(
    JoinableTaskFactory joinableTaskFactory,
    WebViewEnvironment environment,
    PageTheme theme,
    ExternalBrowser browser,
    BackgroundWork work,
    OutputLog log)
{
    public JoinableTaskFactory JoinableTaskFactory { get; } = joinableTaskFactory;

    public WebViewEnvironment Environment { get; } = environment;

    public PageTheme Theme { get; } = theme;

    public ExternalBrowser Browser { get; } = browser;

    public BackgroundWork Work { get; } = work;

    public OutputLog Log { get; } = log;
}
