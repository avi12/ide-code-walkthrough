using Newtonsoft.Json;

namespace CodeWalkthrough.Core.Web;

/// <summary>
/// Injected into every page before its own scripts: gives the document the language and direction of Visual Studio's
/// UI and the window's name as its title, so a page reads right (and a screen reader says the right language) from the
/// first frame, before the page's own code sets the same from <c>navigator.language</c>.
/// </summary>
public static class PageLocaleScript {
  public static string Build(string languageTag, bool isRightToLeft, string title) => $$"""
        (() => {
          const apply = () => {
            const root = document.documentElement;
            if (!root) return false;
            root.lang = {{JsonConvert.ToString(languageTag)}};
            root.dir = {{JsonConvert.ToString(isRightToLeft ? "rtl" : "ltr")}};
            document.title = {{JsonConvert.ToString(title)}};
            return true;
          };
          if (!apply()) document.addEventListener("readystatechange", apply, { once: true });
          document.addEventListener("DOMContentLoaded", apply, { once: true });
        })();
        """;
}
