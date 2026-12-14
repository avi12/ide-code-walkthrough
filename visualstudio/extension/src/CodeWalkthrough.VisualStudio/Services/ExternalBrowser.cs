using System.ComponentModel;
using System.Diagnostics;
using CodeWalkthrough.Core.Web;
using CodeWalkthrough.VisualStudio.Infrastructure;

namespace CodeWalkthrough.VisualStudio.Services;

/// <summary>Opens <c>http</c> and <c>https</c> URLs in the default browser and refuses every other scheme.</summary>
internal sealed class ExternalBrowser
{
    private readonly OutputLog log;

    public ExternalBrowser(OutputLog log)
    {
        this.log = log;
    }

    public void Open(string? url)
    {
        if (!ExternalUrl.IsOpenable(url))
        {
            log.Write($"Refused to open a link that is not http or https: {url}");
            return;
        }

        try
        {
            using var browser = Process.Start(new ProcessStartInfo(url!) { UseShellExecute = true });
        }
        catch (Win32Exception exception)
        {
            log.Write($"Could not open {url}: {exception.Message}");
        }
    }
}
