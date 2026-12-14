using System;
using System.Collections.Generic;
using System.Text;
using Newtonsoft.Json;

namespace CodeWalkthrough.Core.Theme;

/// <summary>
/// Builds the page theme: the <c>:root</c> style of every variable and the body class, as one script that applies
/// itself as soon as the document has a head and a body, and again whenever it is run.
/// </summary>
public static class ThemeScript {
  public const string STYLE_ELEMENT_ID = "code-walkthrough-theme";
  private const string USER_INTERFACE_FALLBACK = "'Segoe UI', system-ui, sans-serif";
  private const string EDITOR_FALLBACK = "Consolas, 'Courier New', monospace";

  /// <summary>The value of every variable for a theme, each colour read through <paramref name="readColor"/>.</summary>
  public static IReadOnlyDictionary<string, string> Variables(
      ThemeKind kind,
      Func<ThemeVariable, CssColor> readColor,
      ThemeFont environmentFont,
      ThemeFont editorFont) {
    var values = new SortedDictionary<string, string>(StringComparer.Ordinal) {
      [FontVariableNames.FONT_FAMILY] = environmentFont.CssFamily(USER_INTERFACE_FALLBACK),
      [FontVariableNames.FONT_SIZE] = environmentFont.CssSize(),
      [FontVariableNames.EDITOR_FONT_FAMILY] = editorFont.CssFamily(EDITOR_FALLBACK),
      [FontVariableNames.EDITOR_FONT_SIZE] = editorFont.CssSize()
    };
    var isHighContrast = kind == ThemeKind.HighContrast;
    foreach (var variable in ThemeVariableTable.Colors) {
      var isIncluded = variable.Scope == ThemeScope.Always || isHighContrast;
      if (isIncluded) {
        values[variable.Name] = readColor(variable).ToString();
      }
    }

    return values;
  }

  public static string RootCss(IReadOnlyDictionary<string, string> variables) {
    var builder = new StringBuilder(":root {");
    foreach (var pair in variables) {
      builder.Append(' ').Append(pair.Key).Append(": ").Append(pair.Value).Append(';');
    }

    return builder.Append(" }").ToString();
  }

  public static string Build(IReadOnlyDictionary<string, string> variables, ThemeKind kind) {
    var css = JsonConvert.ToString(RootCss(variables));
    var bodyClass = JsonConvert.ToString(ThemeKinds.BodyClass(kind));
    var themeClasses = JsonConvert.SerializeObject(ThemeKinds.AllClasses);
    var elementId = JsonConvert.ToString(STYLE_ELEMENT_ID);
    return $$"""
            (() => {
              const apply = () => {
                if (!document.head || !document.body) return false;
                let style = document.getElementById({{elementId}});
                if (!style) {
                  style = document.createElement("style");
                  style.id = {{elementId}};
                  document.head.appendChild(style);
                }
                style.textContent = {{css}};
                document.body.classList.remove(...{{themeClasses}});
                document.body.classList.add({{bodyClass}});
                return true;
              };
              if (apply()) return;
              const retry = () => { if (apply()) document.removeEventListener("readystatechange", retry); };
              document.addEventListener("readystatechange", retry);
            })();
            """;
  }
}
