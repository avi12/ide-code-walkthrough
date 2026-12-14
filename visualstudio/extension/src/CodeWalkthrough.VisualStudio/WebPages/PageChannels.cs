using System.Collections.Generic;
using CodeWalkthrough.Core.Protocol;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>The Chat and Step channels.</summary>
internal sealed class PageChannels
{
    public PageChannels()
    {
        Chat = new PageChannel(PageName.Chat);
        Step = new PageChannel(PageName.Step);
        All = new[] { Chat, Step };
    }

    public PageChannel Chat { get; }

    public PageChannel Step { get; }

    public IReadOnlyList<PageChannel> All { get; }

    public PageChannel Get(PageName page) => page == PageName.Chat ? Chat : Step;
}
