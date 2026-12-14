using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Services;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>What every <see cref="PageView"/> shares.</summary>
internal sealed class PageViewServices
{
    public PageViewServices(
        JoinableTaskFactory joinableTaskFactory,
        WebViewEnvironment environment,
        PageTheme theme,
        ExternalBrowser browser,
        BackgroundWork work,
        OutputLog log)
    {
        JoinableTaskFactory = joinableTaskFactory;
        Environment = environment;
        Theme = theme;
        Browser = browser;
        Work = work;
        Log = log;
    }

    public JoinableTaskFactory JoinableTaskFactory { get; }

    public WebViewEnvironment Environment { get; }

    public PageTheme Theme { get; }

    public ExternalBrowser Browser { get; }

    public BackgroundWork Work { get; }

    public OutputLog Log { get; }
}
