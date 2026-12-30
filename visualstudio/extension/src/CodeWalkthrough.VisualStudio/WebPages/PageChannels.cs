using System.Collections.Generic;
using CodeWalkthrough.Core.Protocol;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>The Chat and Step channels.</summary>
internal sealed class PageChannels
{
    private readonly PageChannel chat = new(PageName.Chat);
    private readonly PageChannel step = new(PageName.Step);

    public IEnumerable<PageChannel> All => [chat, step];

    public PageChannel Get(PageName page) => page == PageName.Chat ? chat : step;
}
