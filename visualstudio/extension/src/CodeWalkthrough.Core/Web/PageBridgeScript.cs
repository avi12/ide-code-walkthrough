namespace CodeWalkthrough.Core.Web;

/// <summary>
/// Injected into every page before its own scripts: outside VS Code a page sends by dispatching a
/// <c>walkthrough:sent</c> event and receives window <c>message</c> events (visualstudio/PROTOCOL.md), so both are
/// bridged to <c>chrome.webview</c>.
/// </summary>
public static class PageBridgeScript {
  public const string SOURCE = """
        (() => {
          const webview = window.chrome && window.chrome.webview;
          if (!webview) return;
          window.addEventListener("walkthrough:sent", event => webview.postMessage(event.detail));
          webview.addEventListener("message", event => {
            window.dispatchEvent(new MessageEvent("message", { data: event.data }));
          });
        })();
        """;
}
