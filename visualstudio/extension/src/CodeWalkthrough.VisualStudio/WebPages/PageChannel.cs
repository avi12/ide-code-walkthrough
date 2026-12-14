using System;
using System.Collections.Generic;
using CodeWalkthrough.Core.Protocol;
using Microsoft.VisualStudio.Shell;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>
/// One page's link to the host, outliving its view: host messages wait in a bounded queue until the page has
/// loaded, and the page's messages and loads are raised as events. Used on the UI thread only.
/// </summary>
internal sealed class PageChannel
{
    private const int MaximumQueued = 1000;

    private readonly Queue<string> queued = new();
    private PageView? view;
    private bool isLoaded;

    public PageChannel(PageName page)
    {
        Page = page;
    }

    public event Action<PageName>? Loaded;

    public event Action<PageName, JToken>? MessageReceived;

    public PageName Page { get; }

    public PageView? View => view;

    public void Attach(PageView pageView) => view = pageView;

    public void Post(string messageJson)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (isLoaded && view is not null)
        {
            view.Post(messageJson);
            return;
        }

        if (queued.Count == MaximumQueued)
        {
            queued.Dequeue();
        }

        queued.Enqueue(messageJson);
    }

    public void MarkLoading() => isLoaded = false;

    public void MarkLoaded()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        isLoaded = true;
        Loaded?.Invoke(Page);
        while (queued.Count > 0 && view is not null)
        {
            view.Post(queued.Dequeue());
        }
    }

    public void Receive(JToken message) => MessageReceived?.Invoke(Page, message);

    public void Reload()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        view?.Reload();
    }
}
